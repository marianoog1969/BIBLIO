// catalogo_local.rs — catálogo de la BNE en este ordenador (catalogo.db, junto al .exe),
// para obtener los datos de un ISBN sin internet.
//
// Se crea a partir del archivo MARC (ISO 2709) «Monografías modernas» que la BNE publica
// como datos abiertos (CC BY 4.0). Va aparte de biblioteca.db: no entra en las copias de
// seguridad y se puede sustituir cuando la BNE publique otro.

use crate::{auditoria, catalogo::{self, Campo, Ficha}, db, isbn, sesion::Estado};
use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use serde::Serialize;
use std::{fs::File, io::{BufRead, BufReader}, path::{Path, PathBuf}, sync::atomic::{AtomicBool, Ordering}};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

const FIN_REGISTRO: u8 = 0x1D;
const FIN_CAMPO: char = '\u{1E}';
const SUBCAMPO: char = '\u{1F}';
/// Un registro MARC no puede pasar de 99 999 bytes; más que eso es otro tipo de archivo.
const MAX_REGISTRO: u64 = 1 << 20;

static CARGANDO: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Debug, PartialEq)]
pub struct Info { pub libros: i64, pub cargado: String }

pub fn ruta() -> PathBuf { db::ruta_db().with_file_name("catalogo.db") }

fn abrir_lectura(ruta: &Path) -> Option<Connection> {
    if !ruta.is_file() { return None; }
    Connection::open_with_flags(ruta, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX).ok()
}

pub fn info(ruta: &Path) -> Option<Info> {
    abrir_lectura(ruta)?.query_row("SELECT libros, cargado FROM info", [], |r| Ok(Info { libros: r.get(0)?, cargado: r.get(1)? })).ok()
}

/// Ficha de un ISBN ya normalizado. Si no hay catálogo o está dañado, `None`: se busca por internet.
pub fn por_isbn(ruta: &Path, isbn13: &str) -> Option<Ficha> {
    let n: i64 = isbn13.parse().ok()?;
    abrir_lectura(ruta)?.query_row(
        "SELECT titulo, subtitulo, autores, editorial, lugar, anio, paginas, idioma, coleccion, cdu, materias FROM fichas WHERE isbn = ?1", [n],
        |r| Ok(Ficha {
            isbn: isbn13.into(), titulo: r.get(0)?, subtitulo: r.get(1)?, autores: r.get(2)?, editorial: r.get(3)?, lugar: r.get(4)?,
            anio: r.get(5)?, paginas: r.get(6)?, idioma: r.get(7)?, coleccion: r.get(8)?, cdu: r.get(9)?, materias: r.get(10)?,
            fuente: catalogo::FUENTE_BNE.into(),
        })).optional().ok().flatten()
}

/// Separa un registro ISO 2709 en campos. `None` si está mal formado.
fn campos_iso(reg: &[u8]) -> Option<Vec<(String, String)>> {
    let num = |b: &[u8]| std::str::from_utf8(b).ok()?.parse::<usize>().ok();
    let base = num(reg.get(12..17)?)?;
    let directorio = reg.get(24..base.checked_sub(1)?)?;
    directorio.chunks_exact(12).map(|d| {
        let (largo, inicio) = (num(&d[3..7])?, num(&d[7..12])?);
        let texto = String::from_utf8_lossy(reg.get(base + inicio..base + inicio + largo)?);
        Some((String::from_utf8_lossy(&d[..3]).into_owned(), texto.trim_end_matches(FIN_CAMPO).to_string()))
    }).collect()
}

fn campo((tag, texto): &(String, String)) -> Campo<'_> {
    if tag.starts_with("00") { return Campo { tag, ind2: ' ', texto, sub: vec![] }; }
    let mut partes = texto.split(SUBCAMPO);
    let ind2 = partes.next().and_then(|i| i.chars().nth(1)).unwrap_or(' ');
    let sub = partes.filter_map(|p| { let c = p.chars().next()?; Some((c, &p[c.len_utf8()..])) }).collect();
    Campo { tag, ind2, texto: "", sub }
}

/// Lee el archivo MARC y crea el catálogo. El anterior solo se sustituye si todo ha ido bien.
pub fn cargar(origen: &Path, destino: &Path, mut progreso: impl FnMut(u8)) -> Result<Info, String> {
    let archivo = File::open(origen).map_err(|e| format!("No se puede abrir el archivo: {e}"))?;
    let total = archivo.metadata().map_err(|e| e.to_string())?.len().max(1);
    let nuevo = destino.with_extension("nuevo.db");
    let _ = std::fs::remove_file(&nuevo);
    let r = volcar(BufReader::with_capacity(1 << 20, archivo), total, &nuevo, &mut progreso)
        .and_then(|i| std::fs::rename(&nuevo, destino).map(|_| i).map_err(|e| format!("No se ha podido guardar el catálogo: {e}")));
    if r.is_err() { let _ = std::fs::remove_file(&nuevo); }
    r
}

fn volcar(mut lector: impl BufRead, total: u64, nuevo: &Path, progreso: &mut impl FnMut(u8)) -> Result<Info, String> {
    const NO_MARC: &str = "Este archivo no es el catálogo en formato MARC. El correcto se llama monomodernas-MARC.mrc.";
    let mut c = Connection::open(nuevo).map_err(db::err)?;
    // Si se interrumpe, el archivo a medias se descarta: no hace falta diario.
    c.execute_batch("PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA cache_size = -200000;
        CREATE TABLE fichas(isbn INTEGER PRIMARY KEY, titulo TEXT, subtitulo TEXT, autores TEXT, editorial TEXT, lugar TEXT, anio TEXT,
            paginas TEXT, idioma TEXT, coleccion TEXT, cdu TEXT, materias TEXT, puntos INTEGER);
        CREATE TABLE info(libros INTEGER, cargado TEXT);").map_err(db::err)?;
    let tx = c.transaction().map_err(db::err)?;
    let (mut leidos, mut registros, mut malos, mut pct) = (0u64, 0u64, 0u64, 0u8);
    {
        // Con el mismo ISBN en varios registros queda el más completo y, si empatan, el más reciente.
        let mut poner = tx.prepare("INSERT INTO fichas VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)
            ON CONFLICT(isbn) DO UPDATE SET titulo=excluded.titulo, subtitulo=excluded.subtitulo, autores=excluded.autores, editorial=excluded.editorial,
              lugar=excluded.lugar, anio=excluded.anio, paginas=excluded.paginas, idioma=excluded.idioma, coleccion=excluded.coleccion,
              cdu=excluded.cdu, materias=excluded.materias, puntos=excluded.puntos
            WHERE (excluded.puntos, excluded.anio) > (puntos, anio)").map_err(db::err)?;
        let mut buf = Vec::with_capacity(1 << 16);
        loop {
            buf.clear();
            let n = std::io::Read::take(&mut lector, MAX_REGISTRO).read_until(FIN_REGISTRO, &mut buf).map_err(|e| format!("No se ha podido leer el archivo: {e}"))?;
            if n == 0 { break; }
            leidos += n as u64;
            let ini = buf.iter().position(|b| b.is_ascii_digit()).unwrap_or(buf.len());
            let reg = &buf[ini..];
            if buf.iter().all(|b| b.is_ascii_whitespace()) { continue; }
            if buf.last() != Some(&FIN_REGISTRO) {
                return Err(if registros == 0 { NO_MARC.into() } else { "El archivo está incompleto. Descárgalo otra vez.".to_string() });
            }
            registros += 1;
            match campos_iso(reg) {
                None => malos += 1,
                Some(textos) => {
                    if textos.iter().any(|t| t.1.contains('\u{FFFD}')) { malos += 1; }
                    let campos: Vec<Campo> = textos.iter().map(campo).collect();
                    if let Some(f) = catalogo::ficha_marc(&campos) {
                        for i in campos.iter().filter(|c| c.tag == "020").flat_map(|c| c.de('a')).filter_map(isbn::de_marc) {
                            poner.execute(params![i.parse::<i64>().map_err(|e| e.to_string())?, f.titulo, f.subtitulo, f.autores, f.editorial, f.lugar,
                                f.anio, f.paginas, f.idioma, f.coleccion, f.cdu, f.materias, f.puntos() as i64]).map_err(db::err)?;
                        }
                    }
                }
            }
            // Archivo de otro tipo o con otra codificación: mejor avisar que guardar textos rotos.
            if registros == 200 && malos > 50 { return Err(NO_MARC.into()); }
            let p = (leidos * 100 / total).min(100) as u8;
            if p != pct { pct = p; progreso(p); }
        }
    }
    let libros: i64 = tx.query_row("SELECT count(*) FROM fichas", [], |r| r.get(0)).map_err(db::err)?;
    if libros == 0 { return Err(NO_MARC.into()); }
    let i = Info { libros, cargado: db::hoy() };
    tx.execute("INSERT INTO info VALUES (?1,?2)", params![i.libros, i.cargado]).map_err(db::err)?;
    tx.commit().map_err(db::err)?;
    c.close().map_err(|(_, e)| db::err(e))?;
    Ok(i)
}

#[tauri::command]
pub fn info_catalogo(estado: State<Estado>) -> Result<Option<Info>, String> {
    estado.autorizar("config.gestionar").map(|_| ())?;
    Ok(info(&ruta()))
}

/// Pide el archivo y lo carga. Devuelve `None` si se cierra la ventana sin elegir.
#[tauri::command]
pub async fn cargar_catalogo(app: AppHandle) -> Result<Option<Info>, String> {
    app.state::<Estado>().autorizar("config.gestionar").map(|_| ())?;
    if CARGANDO.swap(true, Ordering::SeqCst) { return Err("El catálogo ya se está cargando.".into()); }
    let avisos = app.clone();
    let r = tauri::async_runtime::spawn_blocking(move || {
        let mut d = app.dialog().file().set_title("Elige el archivo monomodernas-MARC.mrc").add_filter("Catálogo MARC", &["mrc"]);
        if let Some(p) = dirs::download_dir() { d = d.set_directory(p); }
        let Some(elegido) = d.blocking_pick_file() else { return Ok(None) };
        let origen = elegido.into_path().map_err(|e| e.to_string())?;
        let i = cargar(&origen, &ruta(), |p| { let _ = app.emit("catalogo-progreso", Some(p)); })?;
        if let Ok((c, u)) = app.state::<Estado>().autorizar("config.gestionar") {
            auditoria::registrar(&c, &u.usuario, "config.catalogo", &format!("{} libros", i.libros))?;
        }
        Ok(Some(i))
    }).await.map_err(|e| e.to_string());
    CARGANDO.store(false, Ordering::SeqCst);
    let _ = avisos.emit("catalogo-progreso", None::<u8>); // terminado, bien o mal
    r?
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// Monta un registro ISO 2709. Los campos de datos llevan indicadores y «$» como separador.
    fn iso(campos: &[(&str, &str)]) -> Vec<u8> {
        let (mut dir, mut datos) = (String::new(), String::new());
        for (tag, t) in campos {
            let t = format!("{}\u{1E}", t.replace('$', "\u{1F}"));
            dir += &format!("{tag}{:04}{:05}", t.len(), datos.len());
            datos += &t;
        }
        let base = 24 + dir.len() + 1;
        format!("{:05}nam a22{base:05} i 4500{dir}\u{1E}{datos}\u{1D}", base + datos.len() + 1).into_bytes()
    }

    fn carpeta(n: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("catalogo-{n}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&p);
        std::fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn carga_y_busca() {
        let d = carpeta("bien");
        let (origen, destino) = (d.join("a.mrc"), d.join("catalogo.db"));
        let c008 = "241107s2024    sp     | |||| 000 f spa  ";
        let mut v = iso(&[("008", c008), ("020", "  $a978-84-376-0494-7 (rúst.)"), ("020", "  $a84-376-0494-X"), ("245", "10$aPobre")]);
        v.extend(b"\n");
        v.extend(iso(&[("008", c008), ("020", "  $a978-84-376-0494-7"), ("100", "1 $aGarcía Márquez, Gabriel,"), ("245", "10$aCien años de soledad :$bnovela /"), ("264", " 1$aMadrid :$bCátedra,$c2024")]));
        v.extend(iso(&[("008", c008), ("020", "  $z9788408163435"), ("245", "10$aISBN anulado")]));
        std::fs::write(&origen, &v).unwrap();
        let mut ultimo = 0;
        let i = cargar(&origen, &destino, |p| ultimo = p).unwrap();
        assert_eq!((i.libros, ultimo), (1, 100));
        assert_eq!(info(&destino), Some(i));
        let f = por_isbn(&destino, "9788437604947").unwrap();
        assert_eq!((f.titulo.as_str(), f.subtitulo.as_str(), f.autores.as_str()), ("Cien años de soledad", "novela", "García Márquez, Gabriel"));
        assert_eq!((f.editorial.as_str(), f.lugar.as_str(), f.anio.as_str(), f.idioma.as_str()), ("Cátedra", "Madrid", "2024", "Español"));
        assert!(por_isbn(&destino, "9788408163435").is_none());

        // Un archivo que no vale o está cortado no estropea el catálogo que ya había.
        for malo in [b"PK\x03\x04 esto es un zip".to_vec(), vec![], v[..v.len() - 40].to_vec()] {
            std::fs::write(&origen, malo).unwrap();
            assert!(cargar(&origen, &destino, |_| ()).is_err());
            assert!(por_isbn(&destino, "9788437604947").is_some());
        }
        assert!(!d.join("catalogo.nuevo.db").exists());
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn sin_catalogo() {
        let d = carpeta("sin");
        assert!(info(&d.join("no.db")).is_none() && por_isbn(&d.join("no.db"), "9788437604947").is_none());
        std::fs::write(d.join("roto.db"), "basura").unwrap();
        assert!(info(&d.join("roto.db")).is_none() && por_isbn(&d.join("roto.db"), "9788437604947").is_none());
        std::fs::remove_dir_all(d).unwrap();
    }

    /// Con un archivo real: MRC=/ruta/archivo.mrc cargo test archivo_real -- --ignored --nocapture
    #[test]
    #[ignore]
    fn archivo_real() {
        let d = carpeta("real");
        let t = std::time::Instant::now();
        println!("{:?} en {:?}", cargar(Path::new(&std::env::var("MRC").unwrap()), &d.join("catalogo.db"), |_| ()), t.elapsed());
        println!("{} bytes", std::fs::metadata(d.join("catalogo.db")).unwrap().len());
        std::fs::remove_dir_all(d).unwrap();
    }
}
