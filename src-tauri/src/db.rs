// db.rs — conexión SQLite (biblioteca.db junto al .exe) y migraciones.

use rusqlite::{functions::FunctionFlags, Connection};
use std::path::PathBuf;

pub const VERSION_ESQUEMA: i64 = 4;

pub fn ruta_db() -> PathBuf {
    let mut p = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("."));
    p.pop();
    p.push("biblioteca.db");
    p
}

pub fn abrir() -> Result<Connection, String> {
    let ruta = ruta_db();
    let conn = Connection::open(&ruta)
        .map_err(|e| format!("No se pudo abrir la base de datos {}: {e}", ruta.display()))?;
    preparar(&conn)?;
    Ok(conn)
}

/// Texto sin acentos ni mayúsculas, para buscar «garcia» y encontrar «García».
pub fn normalizar(s: &str) -> String {
    deunicode::deunicode(s).to_lowercase()
}

/// Escapa los comodines de LIKE y añade % a los lados (usar con ESCAPE '\').
pub fn patron(palabra: &str) -> String {
    let p = normalizar(palabra).replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_");
    format!("%{p}%")
}

pub fn preparar(conn: &Connection) -> Result<(), String> {
    conn.create_scalar_function(
        "norm", 1,
        FunctionFlags::SQLITE_UTF8 | FunctionFlags::SQLITE_DETERMINISTIC,
        |ctx| Ok(normalizar(&ctx.get::<Option<String>>(0)?.unwrap_or_default())),
    ).map_err(err)?;
    conn.execute_batch("PRAGMA foreign_keys = ON;").map_err(err)?;
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).map_err(err)?;
    if version > VERSION_ESQUEMA {
        return Err("La base de datos es de una versión más reciente de la aplicación.".into());
    }
    if version < 1 {
        conn.execute_batch(&format!("BEGIN; {ESQUEMA_V1} PRAGMA user_version = 1; COMMIT;")).map_err(err)?;
        crate::permisos::sembrar(conn)?;
    }
    if version < 2 {
        // Qué etiquetas y carnés se han impreso ya.
        conn.execute_batch("BEGIN;
            ALTER TABLE ejemplares ADD COLUMN impreso INTEGER NOT NULL DEFAULT 0;
            ALTER TABLE lectores ADD COLUMN impreso INTEGER NOT NULL DEFAULT 0;
            PRAGMA user_version = 2; COMMIT;").map_err(err)?;
    }
    if version < 3 {
        // Dónde está cada ejemplar.
        conn.execute_batch("BEGIN;
            ALTER TABLE ejemplares ADD COLUMN sala TEXT NOT NULL DEFAULT '';
            ALTER TABLE ejemplares ADD COLUMN estante TEXT NOT NULL DEFAULT '';
            ALTER TABLE ejemplares ADD COLUMN balda TEXT NOT NULL DEFAULT '';
            PRAGMA user_version = 3; COMMIT;").map_err(err)?;
    }
    if version < 4 {
        // Lista de ubicaciones para elegir; recoge las que ya se habían escrito a mano.
        conn.execute_batch("BEGIN;
            CREATE TABLE ubicaciones (
                sala TEXT NOT NULL, estante TEXT NOT NULL, balda TEXT NOT NULL,
                PRIMARY KEY (sala, estante, balda)
            );
            INSERT INTO ubicaciones SELECT DISTINCT sala, estante, balda FROM ejemplares WHERE sala || estante || balda <> '';
            PRAGMA user_version = 4; COMMIT;").map_err(err)?;
    }
    Ok(())
}

pub fn err(e: rusqlite::Error) -> String {
    format!("Error de base de datos: {e}")
}

pub fn hoy() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

pub fn ahora() -> String {
    chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string()
}

pub fn hoy_mas(dias: i64) -> String {
    (chrono::Local::now().date_naive() + chrono::Duration::days(dias)).format("%Y-%m-%d").to_string()
}

const ESQUEMA_V1: &str = r#"
CREATE TABLE config (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);

CREATE TABLE roles (
    id INTEGER PRIMARY KEY, nombre TEXT NOT NULL UNIQUE COLLATE NOCASE,
    descripcion TEXT, es_sistema INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE rol_permisos (
    rol_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permiso TEXT NOT NULL, activo INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (rol_id, permiso)
);
CREATE TABLE usuarios (
    id INTEGER PRIMARY KEY, usuario TEXT NOT NULL UNIQUE COLLATE NOCASE,
    nombre TEXT NOT NULL, hash TEXT NOT NULL,
    rol_id INTEGER NOT NULL REFERENCES roles(id),
    activo INTEGER NOT NULL DEFAULT 1, debe_cambiar INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE auditoria (
    id INTEGER PRIMARY KEY, usuario TEXT NOT NULL, accion TEXT NOT NULL,
    detalle TEXT NOT NULL, fecha TEXT NOT NULL
);
CREATE INDEX ix_auditoria_fecha ON auditoria(fecha);

CREATE TABLE libros (
    id INTEGER PRIMARY KEY, isbn TEXT, titulo TEXT NOT NULL, subtitulo TEXT NOT NULL DEFAULT '',
    autores TEXT NOT NULL DEFAULT '', editorial TEXT NOT NULL DEFAULT '', lugar TEXT NOT NULL DEFAULT '',
    anio TEXT NOT NULL DEFAULT '', paginas TEXT NOT NULL DEFAULT '', idioma TEXT NOT NULL DEFAULT '',
    coleccion TEXT NOT NULL DEFAULT '', cdu TEXT NOT NULL DEFAULT '', materias TEXT NOT NULL DEFAULT '',
    signatura TEXT NOT NULL DEFAULT '', -- sin uso desde la 1.8; se conserva lo que ya hubiera
    notas TEXT NOT NULL DEFAULT '', fuente TEXT NOT NULL DEFAULT '',
    creado TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_libros_isbn ON libros(isbn) WHERE isbn IS NOT NULL;
CREATE TABLE ejemplares (
    id INTEGER PRIMARY KEY, libro_id INTEGER NOT NULL REFERENCES libros(id) ON DELETE CASCADE,
    codigo TEXT NOT NULL UNIQUE COLLATE NOCASE,
    estado TEXT NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','extraviado','baja'))
);
CREATE INDEX ix_ejemplares_libro ON ejemplares(libro_id);

CREATE TABLE lectores (
    id INTEGER PRIMARY KEY, numero TEXT NOT NULL UNIQUE COLLATE NOCASE,
    nombre TEXT NOT NULL, apellidos TEXT NOT NULL DEFAULT '', documento TEXT NOT NULL DEFAULT '',
    telefono TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', notas TEXT NOT NULL DEFAULT '',
    activo INTEGER NOT NULL DEFAULT 1, alta TEXT NOT NULL
);
CREATE TABLE prestamos (
    id INTEGER PRIMARY KEY,
    ejemplar_id INTEGER NOT NULL REFERENCES ejemplares(id),
    lector_id INTEGER NOT NULL REFERENCES lectores(id),
    fecha TEXT NOT NULL, vence TEXT NOT NULL, devuelto TEXT,
    renovaciones INTEGER NOT NULL DEFAULT 0
);
-- Un ejemplar no puede estar prestado dos veces a la vez.
CREATE UNIQUE INDEX ux_prestamo_abierto ON prestamos(ejemplar_id) WHERE devuelto IS NULL;
CREATE INDEX ix_prestamos_lector ON prestamos(lector_id);
"#;

#[cfg(test)]
mod tests {
    #[test]
    fn la_version_4_recoge_lo_escrito_a_mano() {
        let c = super::prueba();
        c.execute_batch("DROP TABLE ubicaciones; PRAGMA user_version = 3;
            INSERT INTO libros(titulo, creado) VALUES ('Uno', '');
            INSERT INTO ejemplares(libro_id, codigo, sala, estante, balda) VALUES (1,'E000001','A','3','2'), (1,'E000002','A','3','2'), (1,'E000003','','','');").unwrap();
        super::preparar(&c).unwrap();
        let s = crate::ubicacion::sitios(&c).unwrap();
        assert_eq!((s.len(), s[0].texto.as_str(), s[0].ejemplares), (1, "Sala A · Estante 3 · Balda 2", 2));
    }

    #[test]
    fn actualiza_desde_la_version_1() {
        let c = rusqlite::Connection::open_in_memory().unwrap();
        c.execute_batch(&format!("{} PRAGMA user_version = 1;", super::ESQUEMA_V1)).unwrap();
        c.execute("INSERT INTO lectores(numero, nombre, alta) VALUES ('L00001', 'Ana', '2026-12-31')", []).unwrap();
        c.execute_batch("INSERT INTO libros(titulo, creado) VALUES ('Uno', ''); INSERT INTO ejemplares(libro_id, codigo) VALUES (1, 'E000001');").unwrap();
        super::preparar(&c).unwrap();
        super::preparar(&c).unwrap();
        assert_eq!(crate::libros::ficha(&c, 1, true).unwrap().ejemplares[0].ubicacion, "");
        let n: i64 = c.query_row("SELECT COUNT(*) FROM lectores WHERE impreso = 0", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 1);
    }
}

#[cfg(test)]
pub fn prueba() -> Connection {
    let c = Connection::open_in_memory().unwrap();
    preparar(&c).unwrap();
    c
}
