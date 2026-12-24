// App de Windows do FutTrack: uma janela com a mesma app do browser lá dentro.
// Os dados são gravados pela própria app (js/armazenamento.js) em Documentos\FutTrack.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;

fn main() {
    tauri::Builder::default()
        // Só pode haver uma janela aberta: duas a gravar o mesmo ficheiro estragavam os dados.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(janela) = app.get_webview_window("main") {
                let _ = janela.unminimize();
                let _ = janela.set_focus();
            }
        }))
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        // Atualizações: a app vê se há uma versão nova nas releases do GitHub (js/atualizacoes.js).
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .run(tauri::generate_context!())
        .expect("erro ao abrir o FutTrack");
}
