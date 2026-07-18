fn main() -> Result<(), Box<dyn std::error::Error>> {
    println!("cargo:rerun-if-changed=../../proto/colorvision.proto");

    let protoc_available = std::process::Command::new("protoc")
        .arg("--version")
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .is_ok();

    if !protoc_available {
        eprintln!("warning: protoc not found, using pre-generated proto code");
        return Ok(());
    }

    tonic_build::configure()
        .build_client(false)
        .build_server(true)
        .out_dir("src/generated")
        .compile_protos(&["../../proto/colorvision.proto"], &["../../proto"])?;

    Ok(())
}
