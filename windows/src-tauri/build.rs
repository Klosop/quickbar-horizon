fn main() {
    tauri_build::build();

    #[cfg(target_os = "windows")]
    {
        cc::Build::new()
            .cpp(true)
            .file("native/controller_shim.cpp")
            .flag_if_supported("/std:c++17")
            .compile("quickbar_gameinput");

        println!("cargo:rustc-link-lib=GameInput");
        println!("cargo:rerun-if-changed=native/controller_shim.cpp");
    }
}
