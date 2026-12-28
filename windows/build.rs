fn main() {
    println!("cargo:rerun-if-changed=../art/farah.ico");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        winresource::WindowsResource::new().set_icon("../art/farah.ico").set("ProductName", "Farah").set("FileDescription", "Farah").compile().expect("resource");
    }
}
