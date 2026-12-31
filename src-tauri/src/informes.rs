// informes.rs — listados en PDF oficial, Excel o CSV. Los datos salen siempre del backend.

use crate::{auditoria, db, exportar, lectores, libros, pdf, prestamos, sesion::Estado, ubicacion::{self, Ubicacion}};
use rusqlite::Connection;
use tauri::State;

pub struct Listado { pub titulo: &'static str, pub permiso: &'static str, pub columnas: Vec<(&'static str, f32)>, pub filas: Vec<Vec<String>> }

/// 2026-12-31 → 31/12/2026
pub fn fecha(s: &str) -> String {
    match s.get(..10).map(|d| d.split('-').collect::<Vec<_>>()).as_deref() {
        Some([a, m, d]) => format!("{d}/{m}/{a}"),
        _ => s.to_string(),
    }
}

/// (columna, ancho relativo en el PDF).
pub fn componer(c: &Connection, tipo: &str, q: &str) -> Result<Listado, String> {
    Ok(match tipo {
        "libros" => Listado {
            titulo: "CATÁLOGO DE LIBROS", permiso: "libros.ver",
            columnas: vec![("Título", 3.2), ("Autores", 2.4), ("Editorial", 1.5), ("Año", 0.6), ("ISBN", 1.35), ("Signatura", 1.1), ("Disp.", 0.6)],
            filas: libros::buscar(c, q, None)?.filas.into_iter().map(|l| vec![
                if l.subtitulo.is_empty() { l.titulo } else { format!("{}: {}", l.titulo, l.subtitulo) },
                l.autores, l.editorial, l.anio, l.isbn, l.signatura, format!("{}/{}", l.disponibles, l.total)]).collect(),
        },
        "ubicaciones" => {
            let mut st = c.prepare(&format!("SELECT e.sala, e.estante, e.balda, l.titulo, l.autores, l.signatura, e.codigo,
                EXISTS(SELECT 1 FROM prestamos p WHERE p.ejemplar_id = e.id AND p.devuelto IS NULL)
                FROM ejemplares e JOIN libros l ON l.id = e.libro_id WHERE e.estado = 'activo' ORDER BY {}, norm(l.signatura), norm(l.titulo), e.id", ubicacion::ORDEN)).map_err(db::err)?;
            let filas = st.query_map([], |r| {
                let u = Ubicacion::nueva(r.get(0)?, r.get(1)?, r.get(2)?);
                Ok(vec![if u.vacia() { "Sin ubicar".into() } else { u.texto() }, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, if r.get(7)? { "Prestado".into() } else { "En su sitio".into() }])
            }).map_err(db::err)?.collect::<Result<_, _>>().map_err(db::err)?;
            Listado { titulo: "INVENTARIO POR UBICACIÓN", permiso: "libros.ver",
                columnas: vec![("Ubicación", 2.2), ("Título", 2.8), ("Autores", 2.0), ("Signatura", 1.2), ("Ejemplar", 0.95), ("Estado", 0.95)], filas }
        }
        "lectores" => Listado {
            titulo: "LECTORES", permiso: "lectores.ver",
            columnas: vec![("Número", 0.9), ("Apellidos", 2.0), ("Nombre", 1.5), ("Documento", 1.2), ("Teléfono", 1.2), ("Alta", 1.0), ("Prést.", 0.6), ("Activo", 0.6)],
            filas: lectores::buscar(c, q, false, None)?.filas.into_iter().map(|l| vec![
                l.numero, l.apellidos, l.nombre, l.documento, l.telefono, fecha(&l.alta), l.prestados.to_string(), if l.activo { "Sí" } else { "No" }.into()]).collect(),
        },
        "activos" | "vencidos" | "historial" => {
            let hist = tipo == "historial";
            let mut columnas = vec![("Título", 3.0), ("Ejemplar", 0.9), ("Lector", 2.2), ("Número", 0.85), ("Prestado", 1.0), ("Vence", 1.0)];
            if hist { columnas.push(("Devuelto", 1.0)); }
            Listado {
                titulo: match tipo { "activos" => "PRÉSTAMOS EN CURSO", "vencidos" => "PRÉSTAMOS VENCIDOS", _ => "HISTORIAL DE PRÉSTAMOS" },
                permiso: "prestamos.ver", columnas,
                filas: prestamos::buscar(c, tipo, q, None, None)?.filas.into_iter().map(|p| {
                    let mut f = vec![p.titulo, p.codigo, p.lector, p.numero, fecha(&p.fecha), fecha(&p.vence)];
                    if hist { f.push(p.devuelto.map(|d| fecha(&d)).unwrap_or_default()); }
                    f
                }).collect(),
            }
        }
        _ => return Err("Listado desconocido.".into()),
    })
}

pub fn generar(l: &Listado, q: &str, formato: &str) -> Result<Vec<u8>, String> {
    let cab: Vec<&str> = l.columnas.iter().map(|k| k.0).collect();
    match formato {
        "xlsx" => exportar::excel(&cab, &l.filas),
        "csv" => Ok(exportar::csv(&cab, &l.filas)),
        "pdf" => {
            let mut sub = format!("{} · {} {}", fecha(&db::hoy()), l.filas.len(), if l.filas.len() == 1 { "registro" } else { "registros" });
            if !q.trim().is_empty() { sub.push_str(&format!(" · Búsqueda: «{}»", q.trim())); }
            pdf::tabla(l.titulo, &sub, &l.columnas, &l.filas)
        }
        _ => Err("Formato desconocido.".into()),
    }
}

#[tauri::command(async)]
pub fn exportar_listado(estado: State<Estado>, tipo: String, q: String, formato: String) -> Result<String, String> {
    let (c, u) = estado.autorizar("informes.exportar")?;
    let l = componer(&c, &tipo, &q)?;
    if !u.permisos.iter().any(|p| p == l.permiso) { return Err("No tienes permiso para ver estos datos.".into()); }
    let bytes = generar(&l, &q, &formato)?;
    let nombre = match tipo.as_str() { "libros" => "Catálogo de libros", "ubicaciones" => "Inventario por ubicación", "lectores" => "Lectores", "activos" => "Préstamos en curso", "vencidos" => "Préstamos vencidos", _ => "Historial de préstamos" };
    let ruta = exportar::guardar(nombre, &formato, &bytes)?;
    auditoria::registrar(&c, &u.usuario, "informes.exportar", &format!("{nombre} ({formato})"))?;
    // Si no hay programa para abrirlo, el fichero ya está guardado.
    let _ = exportar::abrir(&ruta.to_string_lossy());
    Ok(ruta.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    /// Deja muestras en target/muestras para revisarlas a mano.
    #[test]
    fn muestras() {
        let c = db::prueba();
        for i in 0..70 {
            libros::guardar(&c, &libros::Libro { titulo: format!("Título número {i} con acentos y eñes"), subtitulo: if i % 4 == 0 { "un subtítulo bastante largo que obliga a partir la línea en varias".into() } else { String::new() },
                autores: "García Márquez, Gabriel; Łukasz, Żółć".into(), editorial: "Cátedra".into(), anio: "2024".into(), signatura: "821.134.2".into(), ..Default::default() }, 1, &Default::default(), "u").unwrap();
        }
        libros::guardar(&c, &libros::Libro { titulo: "Supercalifragilisticoespialidoso".repeat(6), ..Default::default() }, 1, &Default::default(), "u").unwrap();
        let l = componer(&c, "libros", "").unwrap();
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("target/muestras");
        std::fs::create_dir_all(&dir).unwrap();
        for f in ["pdf", "xlsx", "csv"] { std::fs::write(dir.join(format!("libros.{f}")), generar(&l, "", f).unwrap()).unwrap(); }
        for t in ["lectores", "activos", "vencidos", "historial"] { generar(&componer(&c, t, "").unwrap(), "x", "pdf").unwrap(); }
        assert_eq!(fecha("2026-12-31"), "31/12/2026");
    }
}
