// sesion.rs — login con usuarios propios de la app (contraseñas con Argon2) y sesión.
// La sesión vive en el backend: el frontend nunca dice quién es ni qué puede hacer.

use crate::{auditoria, db, permisos};
use argon2::password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};
use tauri::State;

const MAX_FALLOS: u32 = 5;
const BLOQUEO: Duration = Duration::from_secs(60);

pub struct Estado {
    db: Mutex<Connection>,
    error_db: Option<String>,
    sesion: Mutex<Option<i64>>,
    fallos: Mutex<HashMap<String, (u32, Instant)>>,
}

#[derive(Serialize, Clone)]
pub struct Sesion {
    #[serde(skip)] pub id: i64,
    pub usuario: String, pub nombre: String, pub rol: String, pub permisos: Vec<String>,
    #[serde(rename = "debeCambiar")] pub debe_cambiar: bool,
}

#[derive(Serialize)]
pub struct EstadoInicial { pub error: Option<String>, #[serde(rename = "sinUsuarios")] pub sin_usuarios: bool, pub ruta: String }

#[derive(Serialize)]
pub struct Usuario { pub id: i64, pub usuario: String, pub nombre: String, #[serde(rename = "rolId")] pub rol_id: i64, pub rol: String, pub activo: bool }

#[derive(Deserialize)]
pub struct DatosUsuario {
    pub id: Option<i64>, pub usuario: String, pub nombre: String, #[serde(rename = "rolId")] pub rol_id: i64,
    pub activo: bool, #[serde(default)] pub password: String,
}

impl Estado {
    pub fn nuevo(db: Result<Connection, String>) -> Self {
        let (conn, error_db) = match db {
            Ok(c) => (c, None),
            Err(e) => (Connection::open_in_memory().expect("SQLite en memoria"), Some(e)),
        };
        Self { db: Mutex::new(conn), error_db, sesion: Mutex::new(None), fallos: Mutex::new(HashMap::new()) }
    }

    pub fn conexion(&self) -> Result<MutexGuard<'_, Connection>, String> {
        if let Some(e) = &self.error_db { return Err(e.clone()); }
        Ok(self.db.lock().unwrap_or_else(|e| e.into_inner()))
    }

    /// Exige sesión iniciada; relee usuario, rol y permisos de la base en cada llamada.
    pub fn sesion(&self) -> Result<(MutexGuard<'_, Connection>, Sesion), String> {
        let id = self.sesion.lock().unwrap_or_else(|e| e.into_inner()).ok_or("Inicia sesión para continuar.")?;
        let c = self.conexion()?;
        let s = cargar(&c, id)?.ok_or("Tu usuario ya no está activo.")?;
        Ok((c, s))
    }

    /// Exige sesión y el permiso indicado. Con la contraseña pendiente de cambio no autoriza nada.
    pub fn autorizar(&self, clave: &str) -> Result<(MutexGuard<'_, Connection>, Sesion), String> {
        let (c, s) = self.sesion()?;
        if s.debe_cambiar { return Err("Cambia primero tu contraseña.".into()); }
        if !s.permisos.iter().any(|p| p == clave) { return Err("No tienes permiso para esta acción.".into()); }
        Ok((c, s))
    }
}

fn cargar(c: &Connection, id: i64) -> Result<Option<Sesion>, String> {
    let fila = c.query_row(
        "SELECT u.usuario, u.nombre, r.nombre, u.debe_cambiar, r.id FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE u.id = ?1 AND u.activo = 1",
        [id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, bool>(3)?, r.get::<_, i64>(4)?)),
    ).optional().map_err(db::err)?;
    let Some((usuario, nombre, rol, debe_cambiar, rol_id)) = fila else { return Ok(None) };
    let permisos = permisos::efectivos(c, rol_id, &rol)?;
    Ok(Some(Sesion { id, usuario, nombre, rol, permisos, debe_cambiar }))
}

fn cifrar(password: &str) -> Result<String, String> {
    if password.chars().count() < 8 { return Err("La contraseña debe tener al menos 8 caracteres.".into()); }
    Argon2::default().hash_password(password.as_bytes(), &SaltString::generate(&mut OsRng))
        .map(|h| h.to_string()).map_err(|e| e.to_string())
}

fn verificar(password: &str, hash: &str) -> bool {
    PasswordHash::new(hash).map(|h| Argon2::default().verify_password(password.as_bytes(), &h).is_ok()).unwrap_or(false)
}

fn hay_usuarios(c: &Connection) -> Result<bool, String> {
    c.query_row("SELECT EXISTS(SELECT 1 FROM usuarios)", [], |r| r.get(0)).map_err(db::err)
}

pub fn alta_primero(c: &Connection, usuario: &str, nombre: &str, password: &str) -> Result<i64, String> {
    if hay_usuarios(c)? { return Err("La aplicación ya tiene usuarios.".into()); }
    let rol: i64 = c.query_row("SELECT id FROM roles WHERE nombre = ?1", [permisos::SUPERADMIN], |r| r.get(0)).map_err(db::err)?;
    let (usuario, nombre) = (usuario.trim(), nombre.trim());
    if usuario.is_empty() || nombre.is_empty() { return Err("Rellena el usuario y el nombre.".into()); }
    c.execute("INSERT INTO usuarios(usuario, nombre, hash, rol_id) VALUES (?1,?2,?3,?4)", params![usuario, nombre, cifrar(password)?, rol]).map_err(db::err)?;
    let id = c.last_insert_rowid();
    auditoria::registrar(c, usuario, "usuarios.alta", "Primer usuario (superadmin)")?;
    Ok(id)
}

pub fn autenticar(c: &Connection, usuario: &str, password: &str) -> Result<i64, String> {
    let fila: Option<(i64, String, bool)> = c.query_row("SELECT id, hash, activo FROM usuarios WHERE usuario = ?1", [usuario.trim()],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).optional().map_err(db::err)?;
    match fila {
        Some((id, hash, true)) if verificar(password, &hash) => Ok(id),
        _ => Err("Usuario o contraseña incorrectos.".into()),
    }
}

pub fn guardar(c: &Connection, d: &DatosUsuario, quien: &Sesion) -> Result<(), String> {
    let (usuario, nombre) = (d.usuario.trim(), d.nombre.trim());
    if usuario.is_empty() || nombre.is_empty() { return Err("Rellena el usuario y el nombre.".into()); }
    let tx = c.unchecked_transaction().map_err(db::err)?;
    let es_super = |rol_id: i64| -> Result<bool, String> {
        tx.query_row("SELECT nombre = ?2 FROM roles WHERE id = ?1", params![rol_id, permisos::SUPERADMIN], |r| r.get(0)).map_err(|_| "El rol no existe.".to_string())
    };
    // Solo un superadmin puede crear, modificar o nombrar a otro superadmin.
    let mut toca_super = es_super(d.rol_id)?;
    if let Some(id) = d.id {
        let actual: i64 = tx.query_row("SELECT rol_id FROM usuarios WHERE id = ?1", [id], |r| r.get(0)).map_err(|_| "El usuario no existe.")?;
        toca_super |= es_super(actual)?;
    }
    if toca_super && quien.rol != permisos::SUPERADMIN {
        return Err("Solo un superadmin puede gestionar usuarios superadmin.".into());
    }
    let duplicado = |e: rusqlite::Error| if e.to_string().contains("UNIQUE") { "Ya existe un usuario con ese nombre.".to_string() } else { db::err(e) };
    match d.id {
        None => {
            tx.execute("INSERT INTO usuarios(usuario, nombre, hash, rol_id, activo, debe_cambiar) VALUES (?1,?2,?3,?4,?5,1)",
                params![usuario, nombre, cifrar(&d.password)?, d.rol_id, d.activo]).map_err(duplicado)?;
        }
        Some(id) => {
            tx.execute("UPDATE usuarios SET usuario=?1, nombre=?2, rol_id=?3, activo=?4 WHERE id=?5",
                params![usuario, nombre, d.rol_id, d.activo, id]).map_err(duplicado)?;
            if !d.password.is_empty() {
                tx.execute("UPDATE usuarios SET hash=?1, debe_cambiar=?2 WHERE id=?3", params![cifrar(&d.password)?, id != quien.id, id]).map_err(db::err)?;
            }
        }
    }
    let quedan: i64 = tx.query_row("SELECT COUNT(*) FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE u.activo = 1 AND r.nombre = ?1",
        [permisos::SUPERADMIN], |r| r.get(0)).map_err(db::err)?;
    if quedan == 0 { return Err("Debe quedar al menos un superadmin activo.".into()); }
    auditoria::registrar(&tx, &quien.usuario, if d.id.is_some() { "usuarios.edicion" } else { "usuarios.alta" }, usuario)?;
    tx.commit().map_err(db::err)
}

pub fn cambiar_contrasena(c: &Connection, s: &Sesion, actual: &str, nueva: &str) -> Result<(), String> {
    let hash: String = c.query_row("SELECT hash FROM usuarios WHERE id = ?1", [s.id], |r| r.get(0)).map_err(db::err)?;
    if !verificar(actual, &hash) { return Err("La contraseña actual no es correcta.".into()); }
    if actual == nueva { return Err("La contraseña nueva debe ser distinta de la actual.".into()); }
    c.execute("UPDATE usuarios SET hash=?1, debe_cambiar=0 WHERE id=?2", params![cifrar(nueva)?, s.id]).map_err(db::err)?;
    auditoria::registrar(c, &s.usuario, "usuarios.contrasena", "Cambio de su propia contraseña")
}

#[tauri::command]
pub fn estado_inicial(estado: State<Estado>) -> EstadoInicial {
    let r = estado.conexion().and_then(|c| hay_usuarios(&c));
    EstadoInicial { sin_usuarios: r == Ok(false), error: r.err(), ruta: db::ruta_db().display().to_string() }
}

fn abrir_sesion(estado: &Estado, id: i64) -> Result<Sesion, String> {
    *estado.sesion.lock().unwrap_or_else(|e| e.into_inner()) = Some(id);
    let (_c, s) = estado.sesion()?;
    Ok(s)
}

#[tauri::command(async)]
pub fn crear_primer_usuario(estado: State<Estado>, usuario: String, nombre: String, password: String) -> Result<Sesion, String> {
    let id = alta_primero(&*estado.conexion()?, &usuario, &nombre, &password)?;
    abrir_sesion(&estado, id)
}

#[tauri::command(async)]
pub fn iniciar_sesion(estado: State<Estado>, usuario: String, password: String) -> Result<Sesion, String> {
    let clave = usuario.trim().to_lowercase();
    let mut fallos = estado.fallos.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((n, cuando)) = fallos.get(&clave).copied() {
        if n >= MAX_FALLOS {
            if cuando.elapsed() < BLOQUEO { return Err("Demasiados intentos. Espera un minuto y vuelve a probar.".into()); }
            fallos.remove(&clave);
        }
    }
    let r = {
        let c = estado.conexion()?;
        let r = autenticar(&c, &usuario, &password);
        auditoria::registrar(&c, usuario.trim(), if r.is_ok() { "sesion.entrada" } else { "sesion.fallida" }, "")?;
        r
    };
    match r {
        Ok(id) => { fallos.remove(&clave); drop(fallos); abrir_sesion(&estado, id) }
        Err(e) => { let f = fallos.entry(clave).or_insert((0, Instant::now())); f.0 += 1; f.1 = Instant::now(); Err(e) }
    }
}

#[tauri::command]
pub fn cerrar_sesion(estado: State<Estado>) {
    if let Ok((c, s)) = estado.sesion() { let _ = auditoria::registrar(&c, &s.usuario, "sesion.salida", ""); }
    *estado.sesion.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

#[tauri::command(async)]
pub fn cambiar_mi_contrasena(estado: State<Estado>, actual: String, nueva: String) -> Result<(), String> {
    let (c, s) = estado.sesion()?;
    cambiar_contrasena(&c, &s, &actual, &nueva)
}

#[tauri::command]
pub fn listar_usuarios(estado: State<Estado>) -> Result<Vec<Usuario>, String> {
    let (c, _) = estado.autorizar("usuarios.gestionar")?;
    let mut st = c.prepare("SELECT u.id, u.usuario, u.nombre, u.rol_id, r.nombre, u.activo FROM usuarios u JOIN roles r ON r.id = u.rol_id ORDER BY u.usuario").map_err(db::err)?;
    let r = st.query_map([], |r| Ok(Usuario { id: r.get(0)?, usuario: r.get(1)?, nombre: r.get(2)?, rol_id: r.get(3)?, rol: r.get(4)?, activo: r.get(5)? }))
        .map_err(db::err)?.collect::<Result<_, _>>().map_err(db::err);
    r
}

#[tauri::command(async)]
pub fn guardar_usuario(estado: State<Estado>, datos: DatosUsuario) -> Result<(), String> {
    let (c, s) = estado.autorizar("usuarios.gestionar")?;
    guardar(&c, &datos, &s)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn datos(id: Option<i64>, usuario: &str, rol_id: i64, password: &str) -> DatosUsuario {
        DatosUsuario { id, usuario: usuario.into(), nombre: "N".into(), rol_id, activo: true, password: password.into() }
    }

    #[test]
    fn login_y_roles() {
        let e = Estado::nuevo(Ok(db::prueba()));
        assert!(e.autorizar("libros.ver").is_err(), "sin sesión no se puede nada");
        let id = alta_primero(&e.conexion().unwrap(), "jefe", "Jefe", "secreta123").unwrap();
        assert!(alta_primero(&e.conexion().unwrap(), "otro", "Otro", "secreta123").is_err());
        assert!(autenticar(&e.conexion().unwrap(), "JEFE", "secreta123").is_ok());
        assert!(autenticar(&e.conexion().unwrap(), "jefe", "mala").is_err());
        let jefe = abrir_sesion(&e, id).unwrap();
        assert!(e.autorizar("gestionar_roles").is_ok());

        { // no se puede quedar la app sin superadmin
            let c = e.conexion().unwrap();
            assert!(guardar(&c, &datos(Some(id), "jefe", 2, ""), &jefe).is_err());
            guardar(&c, &datos(None, "admin", 2, "secreta123"), &jefe).unwrap();
            guardar(&c, &datos(None, "lee", 4, "secreta123"), &jefe).unwrap();
            assert!(guardar(&c, &datos(None, "LEE", 4, "secreta123"), &jefe).is_err(), "usuario repetido");
            assert!(guardar(&c, &datos(None, "corta", 4, "123"), &jefe).is_err());
        }
        // Un administrador no puede ascenderse a superadmin.
        let admin = abrir_sesion(&e, 2).unwrap();
        assert!(e.autorizar("libros.ver").is_err(), "debe cambiar la contraseña antes");
        {
            let c = e.conexion().unwrap();
            assert!(guardar(&c, &datos(Some(2), "admin", 1, ""), &admin).is_err());
            assert!(guardar(&c, &datos(Some(1), "jefe", 1, "nuevaclave1"), &admin).is_err());
            cambiar_contrasena(&c, &admin, "secreta123", "distinta456").unwrap();
        }
        assert!(e.autorizar("usuarios.gestionar").is_ok());
        assert!(e.autorizar("gestionar_roles").is_err());
        // Consulta solo ve libros.
        e.conexion().unwrap().execute("UPDATE usuarios SET debe_cambiar = 0", []).unwrap();
        abrir_sesion(&e, 3).unwrap();
        assert!(e.autorizar("libros.ver").is_ok());
        assert!(e.autorizar("lectores.ver").is_err());
        e.conexion().unwrap().execute("UPDATE usuarios SET activo = 0 WHERE id = 3", []).unwrap();
        assert!(e.autorizar("libros.ver").is_err(), "al desactivarlo pierde el acceso");
    }

    #[test]
    fn matriz() {
        let c = db::prueba();
        let k = |rol_id, p: &str| vec![permisos::CambioPermiso { rol_id, permiso: p.into(), activo: true }];
        assert!(permisos::aplicar(&c, &k(1, "libros.ver"), "x").is_err());
        assert!(permisos::aplicar(&c, &k(4, "inventado"), "x").is_err());
        permisos::aplicar(&c, &k(4, "lectores.ver"), "x").unwrap();
        assert!(permisos::efectivos(&c, 4, "Consulta").unwrap().contains(&"lectores.ver".to_string()));
    }
}
