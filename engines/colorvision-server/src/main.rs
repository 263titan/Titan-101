#[allow(unused_qualifications, missing_docs)]
pub mod colorvision {
    pub mod v1 {
        include!("generated/titan.colorvision.v1.rs");
    }
}

mod rpc;
mod tables;

use colorvision::v1::color_vision_service_server::ColorVisionServiceServer;
use rpc::ColorVisionServiceImpl;
use tonic::transport::Server;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let addr = "0.0.0.0:50055".parse()?;
    let svc = ColorVisionServiceServer::new(ColorVisionServiceImpl::default());

    tracing::info!("colorvision-server listening on {addr}");

    Server::builder()
        .add_service(svc)
        .serve(addr)
        .await?;

    Ok(())
}
