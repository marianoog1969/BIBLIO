// Sin consola en Windows en la versión de entrega.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    biblioteca_lib::run()
}
