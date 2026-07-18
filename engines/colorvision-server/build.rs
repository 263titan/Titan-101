fn main() -> Result<(), Box<dyn std::error::Error>> {
    println!("cargo:rerun-if-changed=../../proto/colorvision.proto");

    tonic_build::configure()
        .build_client(false)
        .build_server(true)
        .out_dir("src/generated")
        .compile_protos(
            &["../../proto/colorvision.proto"],
            &["../../proto"],
        )?;

    Ok(())
}
