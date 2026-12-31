// config.rs — normas de préstamo y copia de seguridad.

use crate::{auditoria, db, exportar, sesion::Estado};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Config {
    #[serde(rename = "diasPrestamo")] pub dias_prestamo: i64,
    #[serde(rename = "maxPrestamos")] pub max_prestamos: i64,
    #[serde(rename = "maxRenovaciones")] pub max_renovaciones: i64,
    #[serde(rename = "bloquearVencidos")] pub bloquear_vencidos: bool,
}

pub fn leer(c: &Connection) -> Result<Config, String> {
    let n = |clave: &str, defecto: i64| -> Result<i64, String> {
        Ok(c.query_row("SELECT valor FROM config WHERE clave = ?1", [clave], |r| r.get::<_, String>(0))
            .optional().map_err(db::err)?.and_then(|v| v.parse().ok()).unwrap_or(defecto))
    };
    Ok(Config {
        dias_prestamo: n("dias_prestamo", 21)?, max_prestamos: n("max_prestamos", 3)?,
        max_renovaciones: n("max_renovaciones", 2)?, bloquear_vencidos: n("bloquear_vencidos", 1)? == 1,
    })
}

pub fn guardar(c: &Connection, k: &Config) -> Result<(), String> {
    if !(1..=365).contains(&k.dias_prestamo) { return Err("Los días de préstamo deben estar entre 1 y 365.".into()); }
    if !(1..=100).contains(&k.max_prestamos) { return Err("El máximo de préstamos debe estar entre 1 y 100.".into()); }
    if !(0..=50).contains(&k.max_renovaciones) { return Err("Las renovaciones deben estar entre 0 y 50.".into()); }
    for (clave, v) in [("dias_prestamo", k.dias_prestamo), ("max_prestamos", k.max_prestamos),
        ("max_renovaciones", k.max_renovaciones), ("bloquear_vencidos", k.bloquear_vencidos as i64)] {
        c.execute("INSERT INTO config(clave, valor) VALUES (?1,?2) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor", params![clave, v.to_string()]).map_err(db::err)?;
    }
    Ok(())
}

#[tauri::command]
pub fn leer_config(estado: State<Estado>) -> Result<Config, String> {
    let (c, _) = estado.sesion()?;
    leer(&c)
}

#[tauri::command]
pub fn guardar_config(estado: State<Estado>, config: Config) -> Result<(), String> {
    let (c, u) = estado.autorizar("config.gestionar")?;
    guardar(&c, &config)?;
    auditoria::registrar(&c, &u.usuario, "config.cambio", &format!("{} días, {} préstamos, {} renovaciones, bloquear con vencidos: {}",
        config.dias_prestamo, config.max_prestamos, config.max_renovaciones, if config.bloquear_vencidos { "sí" } else { "no" }))
}

/// Copia completa y coherente de la base en Descargas.
#[tauri::command]
pub fn copia_seguridad(estado: State<Estado>) -> Result<String, String> {
    let (c, u) = estado.autorizar("config.gestionar")?;
    let ruta = exportar::ruta_descargas(&format!("biblioteca copia {}", db::hoy()), "db")?.to_string_lossy().into_owned();
    c.execute("VACUUM INTO ?1", [&ruta]).map_err(db::err)?;
    auditoria::registrar(&c, &u.usuario, "config.copia", &ruta)?;
    Ok(ruta)
}
