// Videos da análise de vídeo: ficam em Documentos\FutTrack\Videos (ou na pasta de dados da app,
// como a base de dados), numa pasta por jogo. A cópia é feita aqui, em Rust, aos bocados de 8 MB:
// um vídeo de 10 GB nunca fica todo em memória, e a app recebe o progresso ("copia-video").
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Emitter, Manager, Runtime};

static CANCELAR: AtomicBool = AtomicBool::new(false);
const BOCADO: usize = 8 * 1024 * 1024;

// Pasta dos vídeos: a mesma base que js/armazenamento.js (Documentos, senão a pasta de dados da app).
fn pasta_videos<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let base = app
        .path()
        .document_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(|e| e.to_string())?;
    Ok(base.join("FutTrack").join("Videos"))
}

// O destino vem da app, relativo à pasta dos vídeos ("jogo-3/parte-1/video-1.mp4"): nada de "..",
// nem caminhos absolutos, para não se poder escrever fora dela.
fn destino_seguro<R: Runtime>(app: &AppHandle<R>, relativo: &str) -> Result<PathBuf, String> {
    let rel = Path::new(relativo);
    if relativo.is_empty() || !rel.components().all(|c| matches!(c, Component::Normal(_))) {
        return Err("caminho inválido".into());
    }
    Ok(pasta_videos(app)?.join(rel))
}

#[derive(Clone, serde::Serialize)]
struct Progresso {
    copiados: u64,
    total: u64,
}

#[tauri::command]
pub async fn copiar_video<R: Runtime>(app: AppHandle<R>, origem: String, destino: String) -> Result<u64, String> {
    let destino = destino_seguro(&app, &destino)?;
    CANCELAR.store(false, Ordering::SeqCst);
    tauri::async_runtime::spawn_blocking(move || {
        let origem = PathBuf::from(origem);
        let total = fs::metadata(&origem).map_err(|e| format!("Não foi possível ler o vídeo: {e}"))?.len();
        if let Some(pasta) = destino.parent() {
            fs::create_dir_all(pasta).map_err(|e| e.to_string())?;
        }
        // Copia para um ficheiro .parcial e só no fim lhe dá o nome certo: um vídeo meio copiado
        // (cancelado, disco cheio, PC desligado) nunca aparece como associado ao jogo.
        let parcial = destino.with_extension("parcial");
        let resultado = (|| -> Result<u64, String> {
            let mut de = File::open(&origem).map_err(|e| format!("Não foi possível abrir o vídeo: {e}"))?;
            let mut para = File::create(&parcial).map_err(|e| e.to_string())?;
            let mut buf = vec![0u8; BOCADO];
            let mut copiados = 0u64;
            let mut ultimo = 0u64;
            loop {
                if CANCELAR.load(Ordering::SeqCst) {
                    return Err("cancelado".into());
                }
                let n = de.read(&mut buf).map_err(|e| e.to_string())?;
                if n == 0 {
                    break;
                }
                para.write_all(&buf[..n]).map_err(|e| format!("Não foi possível gravar o vídeo: {e}"))?;
                copiados += n as u64;
                if copiados - ultimo >= 32 * 1024 * 1024 || copiados == total {
                    ultimo = copiados;
                    let _ = app.emit("copia-video", Progresso { copiados, total });
                }
            }
            para.flush().map_err(|e| e.to_string())?;
            para.sync_all().map_err(|e| e.to_string())?;
            drop(para);
            fs::rename(&parcial, &destino).map_err(|e| e.to_string())?;
            let _ = app.emit("copia-video", Progresso { copiados, total });
            Ok(copiados)
        })();
        if resultado.is_err() {
            let _ = fs::remove_file(&parcial);
        }
        resultado
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn cancelar_copia() {
    CANCELAR.store(true, Ordering::SeqCst);
}

// Apaga o vídeo original, mas só se a cópia na pasta da app existir e tiver o mesmo tamanho.
#[tauri::command]
pub fn apagar_original<R: Runtime>(app: AppHandle<R>, origem: String, copia: String) -> Result<(), String> {
    let copia = destino_seguro(&app, &copia)?;
    let origem = PathBuf::from(origem);
    if origem == copia {
        return Err("é o mesmo ficheiro".into());
    }
    let t_origem = fs::metadata(&origem).map_err(|e| e.to_string())?.len();
    let t_copia = fs::metadata(&copia).map_err(|_| "a cópia não existe".to_string())?.len();
    if t_origem != t_copia {
        return Err("a cópia não está completa".into());
    }
    fs::remove_file(&origem).map_err(|e| e.to_string())
}
