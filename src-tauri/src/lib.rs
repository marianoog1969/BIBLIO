// lib.rs — arranque de la aplicación y registro de comandos.

pub mod auditoria;
pub mod catalogo;
pub mod catalogo_local;
pub mod comandos_url;
pub mod config;
pub mod db;
pub mod etiquetas;
pub mod exportar;
pub mod informes;
pub mod isbn;
pub mod lectores;
pub mod libros;
pub mod pdf;
pub mod permisos;
pub mod prestamos;
pub mod sesion;
pub mod ubicacion;
pub mod validacion_dni;

use sesion::Estado;
use tauri::Manager;

#[tauri::command]
fn get_build_number() -> &'static str {
    env!("BUILD_NUMBER")
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            // Si la base no se puede abrir, la app arranca igual y el login muestra el motivo.
            app.manage(Estado::nuevo(db::abrir()));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_build_number,
            comandos_url::open_url,
            sesion::estado_inicial,
            sesion::crear_primer_usuario,
            sesion::iniciar_sesion,
            sesion::cerrar_sesion,
            sesion::cambiar_mi_contrasena,
            sesion::listar_usuarios,
            sesion::guardar_usuario,
            permisos::get_roles_con_permisos,
            permisos::aplicar_permisos_lote,
            permisos::crear_rol,
            auditoria::obtener_auditoria,
            config::leer_config,
            config::guardar_config,
            config::copia_seguridad,
            catalogo_local::info_catalogo,
            catalogo_local::cargar_catalogo,
            catalogo::buscar_isbn_catalogo,
            catalogo::buscar_texto_catalogo,
            libros::listar_libros,
            libros::obtener_libro,
            libros::libro_por_codigo,
            libros::guardar_libro,
            libros::eliminar_libro,
            libros::anadir_ejemplares,
            libros::cambiar_estado_ejemplar,
            lectores::listar_lectores,
            lectores::guardar_lector,
            lectores::eliminar_lector,
            ubicacion::listar_sitios,
            ubicacion::crear_ubicaciones,
            ubicacion::borrar_ubicacion,
            ubicacion::renombrar_ubicacion,
            ubicacion::colocar_ejemplar,
            ubicacion::ubicar_ejemplar,
            lectores::lector_por_numero,
            etiquetas::pendientes_etiquetas,
            etiquetas::pendientes_carnes,
            etiquetas::imprimir_etiquetas,
            etiquetas::imprimir_carnes,
            prestamos::resumen,
            prestamos::ejemplares_libres,
            prestamos::listar_prestamos,
            prestamos::prestar,
            prestamos::buscar_devolucion,
            prestamos::devolver,
            prestamos::renovar,
            informes::exportar_listado,
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar la aplicación");
}
