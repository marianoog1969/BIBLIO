// libros.rs — catálogo propio: libros y sus ejemplares.

use crate::{auditoria, db, isbn, sesion::Estado, ubicacion::{self, Ubicacion}};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use tauri::State;

pub const LIMITE: i64 = 200;

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct Libro {
    pub id: Option<i64>, pub isbn: String, pub titulo: String, pub subtitulo: String, pub autores: String,
    pub editorial: String, pub lugar: String, pub anio: String, pub paginas: String, pub idioma: String,
    pub coleccion: String, pub cdu: String, pub materias: String, pub signatura: String, pub notas: String,
    pub fuente: String, pub total: i64, pub disponibles: i64, pub ubicaciones: Vec<String>,
}

#[derive(Serialize)]
pub struct Ejemplar { pub id: i64, pub codigo: String, pub estado: String, pub lector: Option<String>, pub vence: Option<String>,
    #[serde(flatten)] pub lugar: Ubicacion, pub ubicacion: String }

#[derive(Serialize)]
pub struct FichaLibro { pub libro: Libro, pub ejemplares: Vec<Ejemplar> }

#[derive(Serialize)]
pub struct Pagina<T> { pub filas: Vec<T>, pub total: i64 }

const CAMPOS: &str = "l.id, COALESCE(l.isbn,''), l.titulo, l.subtitulo, l.autores, l.editorial, l.lugar, l.anio, l.paginas, l.idioma,
    l.coleccion, l.cdu, l.materias, l.signatura, l.notas, l.fuente,
    (SELECT COUNT(*) FROM ejemplares e WHERE e.libro_id = l.id AND e.estado = 'activo'),
    (SELECT COUNT(*) FROM ejemplares e WHERE e.libro_id = l.id AND e.estado = 'activo'
        AND NOT EXISTS (SELECT 1 FROM prestamos p WHERE p.ejemplar_id = e.id AND p.devuelto IS NULL)),
    (SELECT GROUP_CONCAT(s, CHAR(30)) FROM (SELECT DISTINCT e.sala || CHAR(31) || e.estante || CHAR(31) || e.balda AS s
        FROM ejemplares e WHERE e.libro_id = l.id AND e.estado = 'activo' AND e.sala || e.estante || e.balda <> ''))";

fn fila(r: &Row) -> rusqlite::Result<Libro> {
    let sitios: Option<String> = r.get(18)?;
    Ok(Libro {
        id: r.get(0)?, isbn: r.get(1)?, titulo: r.get(2)?, subtitulo: r.get(3)?, autores: r.get(4)?, editorial: r.get(5)?,
        lugar: r.get(6)?, anio: r.get(7)?, paginas: r.get(8)?, idioma: r.get(9)?, coleccion: r.get(10)?, cdu: r.get(11)?,
        materias: r.get(12)?, signatura: r.get(13)?, notas: r.get(14)?, fuente: r.get(15)?, total: r.get(16)?, disponibles: r.get(17)?,
        ubicaciones: sitios.iter().flat_map(|s| s.split('\u{1e}')).map(|s| {
            let mut p = s.split('\u{1f}').map(String::from);
            Ubicacion::nueva(p.next().unwrap_or_default(), p.next().unwrap_or_default(), p.next().unwrap_or_default()).texto()
        }).collect(),
    })
}

/// Cada palabra debe aparecer en algún campo. Sin `limite` devuelve todo (informes).
pub fn buscar(c: &Connection, q: &str, limite: Option<i64>) -> Result<Pagina<Libro>, String> { buscar_en(c, q, None, "", limite) }

/// Igual, pero solo libros con algún ejemplar en uso en ese sitio (vacío = sin ubicar).
/// estado: "disponibles" (queda alguno en la sala), "prestados" (hay alguno fuera) o "" (todos).
pub fn buscar_en(c: &Connection, q: &str, lugar: Option<&Ubicacion>, estado: &str, limite: Option<i64>) -> Result<Pagina<Libro>, String> {
    // Un ISBN con guiones o de 10 cifras se busca por su forma normalizada.
    let mut palabras: Vec<String> = match isbn::normalizar(q) {
        Ok(i) => vec![db::patron(&i)],
        Err(_) => q.split_whitespace().map(db::patron).collect(),
    };
    let texto = "norm(COALESCE(l.isbn,'') || ' ' || l.titulo || ' ' || l.subtitulo || ' ' || l.autores || ' ' || l.editorial || ' ' || l.materias || ' ' || l.cdu || ' ' || l.signatura || ' ' || l.coleccion)";
    let mut donde = if palabras.is_empty() { "1".to_string() } else {
        (1..=palabras.len()).map(|i| format!("({texto} LIKE ?{i} ESCAPE '\\' OR EXISTS (SELECT 1 FROM ejemplares e WHERE e.libro_id = l.id AND norm(e.codigo) LIKE ?{i} ESCAPE '\\'))")).collect::<Vec<_>>().join(" AND ")
    };
    if let Some(u) = lugar {
        let n = palabras.len();
        donde.push_str(&format!(" AND EXISTS (SELECT 1 FROM ejemplares e WHERE e.libro_id = l.id AND e.estado = 'activo' AND e.sala = ?{} AND e.estante = ?{} AND e.balda = ?{})", n + 1, n + 2, n + 3));
        palabras.extend([u.sala.clone(), u.estante.clone(), u.balda.clone()]);
    }
    let abierto = "EXISTS (SELECT 1 FROM prestamos p WHERE p.ejemplar_id = e.id AND p.devuelto IS NULL)";
    match estado {
        "disponibles" => donde.push_str(&format!(" AND EXISTS (SELECT 1 FROM ejemplares e WHERE e.libro_id = l.id AND e.estado = 'activo' AND NOT {abierto})")),
        "prestados" => donde.push_str(&format!(" AND EXISTS (SELECT 1 FROM ejemplares e WHERE e.libro_id = l.id AND {abierto})")),
        _ => {}
    }
    let total = c.query_row(&format!("SELECT COUNT(*) FROM libros l WHERE {donde}"), rusqlite::params_from_iter(&palabras), |r| r.get(0)).map_err(db::err)?;
    let mut st = c.prepare(&format!("SELECT {CAMPOS} FROM libros l WHERE {donde} ORDER BY norm(l.titulo), l.id LIMIT {}", limite.unwrap_or(-1))).map_err(db::err)?;
    let filas = st.query_map(rusqlite::params_from_iter(&palabras), fila).map_err(db::err)?.collect::<Result<_, _>>().map_err(db::err)?;
    Ok(Pagina { filas, total })
}

/// Localiza el libro de un código leído: ISBN o código de ejemplar.
pub fn id_por_codigo(c: &Connection, codigo: &str) -> Result<Option<i64>, String> {
    let e = c.query_row("SELECT libro_id FROM ejemplares WHERE codigo = ?1", [codigo.trim()], |r| r.get(0)).optional().map_err(db::err)?;
    if e.is_some() { return Ok(e); }
    match isbn::normalizar(codigo) {
        Ok(i) => c.query_row("SELECT id FROM libros WHERE isbn = ?1", [i], |r| r.get(0)).optional().map_err(db::err),
        Err(_) => Ok(None),
    }
}

pub fn ficha(c: &Connection, id: i64, con_lector: bool) -> Result<FichaLibro, String> {
    let libro = c.query_row(&format!("SELECT {CAMPOS} FROM libros l WHERE l.id = ?1"), [id], fila).map_err(|_| "El libro no existe.")?;
    let mut st = c.prepare("SELECT e.id, e.codigo, e.estado, TRIM(t.nombre || ' ' || t.apellidos), p.vence, e.sala, e.estante, e.balda FROM ejemplares e
        LEFT JOIN prestamos p ON p.ejemplar_id = e.id AND p.devuelto IS NULL
        LEFT JOIN lectores t ON t.id = p.lector_id WHERE e.libro_id = ?1 ORDER BY e.id").map_err(db::err)?;
    let ejemplares = st.query_map([id], |r| {
        let lector: Option<String> = r.get(3)?;
        let lugar = Ubicacion::nueva(r.get(5)?, r.get(6)?, r.get(7)?);
        // Quien no puede ver lectores sabe que está prestado, pero no a quién.
        Ok(Ejemplar { id: r.get(0)?, codigo: r.get(1)?, estado: r.get(2)?, lector: lector.map(|l| if con_lector { l } else { String::new() }), vence: r.get(4)?, ubicacion: lugar.texto(), lugar })
    }).map_err(db::err)?.collect::<Result<_, _>>().map_err(db::err)?;
    Ok(FichaLibro { libro, ejemplares })
}

pub fn guardar(c: &Connection, l: &Libro, ejemplares: i64, lugar: &Ubicacion, quien: &str) -> Result<i64, String> {
    let titulo = l.titulo.trim();
    if titulo.is_empty() { return Err("El libro necesita un título.".into()); }
    let isbn = if l.isbn.trim().is_empty() { None } else { Some(isbn::normalizar(&l.isbn)?) };
    if let Some(i) = &isbn {
        let otro: Option<i64> = c.query_row("SELECT id FROM libros WHERE isbn = ?1", [i], |r| r.get(0)).optional().map_err(db::err)?;
        if otro.is_some() && otro != l.id { return Err("Ya hay un libro con ese ISBN. Añádele un ejemplar.".into()); }
    }
    let tx = c.unchecked_transaction().map_err(db::err)?;
    let t = |s: &str| s.trim().to_string();
    let datos = params![isbn, titulo, t(&l.subtitulo), t(&l.autores), t(&l.editorial), t(&l.lugar), t(&l.anio), t(&l.paginas),
        t(&l.idioma), t(&l.coleccion), t(&l.cdu), t(&l.materias), t(&l.signatura), t(&l.notas), t(&l.fuente),
        l.id.map(|i| i.to_string()).unwrap_or_else(db::ahora)];
    let id = match l.id {
        Some(id) => {
            let n = tx.execute("UPDATE libros SET isbn=?1, titulo=?2, subtitulo=?3, autores=?4, editorial=?5, lugar=?6, anio=?7, paginas=?8,
                idioma=?9, coleccion=?10, cdu=?11, materias=?12, signatura=?13, notas=?14, fuente=?15 WHERE id = CAST(?16 AS INTEGER)", datos).map_err(db::err)?;
            if n == 0 { return Err("El libro ya no existe.".into()); }
            id
        }
        None => {
            tx.execute("INSERT INTO libros(isbn, titulo, subtitulo, autores, editorial, lugar, anio, paginas, idioma, coleccion, cdu, materias, signatura, notas, fuente, creado)
                VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16)", datos).map_err(db::err)?;
            let id = tx.last_insert_rowid();
            crear_ejemplares(&tx, id, ejemplares, lugar)?;
            id
        }
    };
    auditoria::registrar(&tx, quien, if l.id.is_some() { "libros.edicion" } else { "libros.alta" }, titulo)?;
    tx.commit().map_err(db::err)?;
    Ok(id)
}

/// Código E000001, E000002…: la letra evita confundirlo con un ISBN.
fn crear_ejemplares(c: &Connection, libro: i64, n: i64, lugar: &Ubicacion) -> Result<(), String> {
    if !(1..=100).contains(&n) { return Err("Indica entre 1 y 100 ejemplares.".into()); }
    let u = ubicacion::elegida(c, lugar)?;
    for _ in 0..n {
        let sig: i64 = c.query_row("SELECT COALESCE(MAX(CAST(SUBSTR(codigo, 2) AS INTEGER)), 0) + 1 FROM ejemplares", [], |r| r.get(0)).map_err(db::err)?;
        c.execute("INSERT INTO ejemplares(libro_id, codigo, sala, estante, balda) VALUES (?1,?2,?3,?4,?5)", params![libro, format!("E{sig:06}"), u.sala, u.estante, u.balda]).map_err(db::err)?;
    }
    Ok(())
}

/// Añade copias en el mismo sitio que la última del libro.
pub fn anadir(c: &Connection, id: i64, cantidad: i64, quien: &str) -> Result<(), String> {
    let titulo: String = c.query_row("SELECT titulo FROM libros WHERE id = ?1", [id], |r| r.get(0)).map_err(|_| "El libro no existe.")?;
    let lugar = c.query_row("SELECT sala, estante, balda FROM ejemplares WHERE libro_id = ?1 AND estado = 'activo' ORDER BY id DESC LIMIT 1", [id],
        |r| Ok(Ubicacion::nueva(r.get(0)?, r.get(1)?, r.get(2)?))).optional().map_err(db::err)?.unwrap_or_default();
    crear_ejemplares(c, id, cantidad, &lugar)?;
    auditoria::registrar(c, quien, "ejemplares.alta", &format!("{titulo}: {cantidad}"))
}

pub fn eliminar(c: &Connection, id: i64, quien: &str) -> Result<(), String> {
    let titulo: String = c.query_row("SELECT titulo FROM libros WHERE id = ?1", [id], |r| r.get(0)).map_err(|_| "El libro no existe.")?;
    let usado: bool = c.query_row("SELECT EXISTS(SELECT 1 FROM prestamos p JOIN ejemplares e ON e.id = p.ejemplar_id WHERE e.libro_id = ?1)", [id], |r| r.get(0)).map_err(db::err)?;
    if usado { return Err("Este libro tiene préstamos en su historial y no se puede eliminar. Da de baja sus ejemplares.".into()); }
    c.execute("DELETE FROM libros WHERE id = ?1", [id]).map_err(db::err)?;
    auditoria::registrar(c, quien, "libros.eliminar", &titulo)
}

pub fn cambiar_estado(c: &Connection, id: i64, nuevo: &str, quien: &str) -> Result<(), String> {
    if !["activo", "extraviado", "baja"].contains(&nuevo) { return Err("Estado no válido.".into()); }
    let (codigo, prestado): (String, bool) = c.query_row(
        "SELECT codigo, EXISTS(SELECT 1 FROM prestamos p WHERE p.ejemplar_id = e.id AND p.devuelto IS NULL) FROM ejemplares e WHERE id = ?1",
        [id], |r| Ok((r.get(0)?, r.get(1)?))).map_err(|_| "El ejemplar no existe.")?;
    if prestado { return Err("El ejemplar está prestado. Registra antes la devolución.".into()); }
    c.execute("UPDATE ejemplares SET estado = ?1 WHERE id = ?2", params![nuevo, id]).map_err(db::err)?;
    auditoria::registrar(c, quien, "ejemplares.estado", &format!("{codigo}: {nuevo}"))
}

#[tauri::command]
pub fn listar_libros(estado: State<Estado>, q: String, lugar: Option<Ubicacion>, situacion: String) -> Result<Pagina<Libro>, String> {
    let (c, _) = estado.autorizar("libros.ver")?;
    buscar_en(&c, &q, lugar.as_ref(), &situacion, Some(LIMITE))
}

#[tauri::command]
pub fn obtener_libro(estado: State<Estado>, id: i64) -> Result<FichaLibro, String> {
    let (c, u) = estado.autorizar("libros.ver")?;
    ficha(&c, id, u.permisos.iter().any(|p| p == "lectores.ver"))
}

#[tauri::command]
pub fn libro_por_codigo(estado: State<Estado>, codigo: String) -> Result<Option<i64>, String> {
    let (c, _) = estado.autorizar("libros.ver")?;
    id_por_codigo(&c, &codigo)
}

#[tauri::command]
pub fn guardar_libro(estado: State<Estado>, libro: Libro, ejemplares: i64, lugar: Ubicacion) -> Result<i64, String> {
    let (c, u) = estado.autorizar("libros.editar")?;
    guardar(&c, &libro, ejemplares, &lugar, &u.usuario)
}

#[tauri::command]
pub fn eliminar_libro(estado: State<Estado>, id: i64) -> Result<(), String> {
    let (c, u) = estado.autorizar("libros.eliminar")?;
    eliminar(&c, id, &u.usuario)
}

#[tauri::command]
pub fn anadir_ejemplares(estado: State<Estado>, id: i64, cantidad: i64) -> Result<(), String> {
    let (c, u) = estado.autorizar("libros.editar")?;
    anadir(&c, id, cantidad, &u.usuario)
}

#[tauri::command]
pub fn cambiar_estado_ejemplar(estado: State<Estado>, id: i64, nuevo: String) -> Result<(), String> {
    let (c, u) = estado.autorizar("libros.editar")?;
    cambiar_estado(&c, id, &nuevo, &u.usuario)
}
