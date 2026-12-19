{
  description = "Gatto Keys development shell";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.05";

  outputs = { nixpkgs, ... }: {
    devShells = nixpkgs.lib.genAttrs [
      "x86_64-linux"
      "aarch64-linux"
      "x86_64-darwin"
      "aarch64-darwin"
    ] (system:
      let pkgs = nixpkgs.legacyPackages.${system};
      in {
        default = pkgs.mkShellNoCC ({
          packages = [ pkgs.nodejs_24 ] ++ nixpkgs.lib.optionals pkgs.stdenv.isLinux [ pkgs.chromium ];
        } // nixpkgs.lib.optionalAttrs pkgs.stdenv.isLinux {
          CHROMIUM_PATH = nixpkgs.lib.getExe pkgs.chromium;
          FONTCONFIG_FILE = pkgs.makeFontsConf { fontDirectories = [ pkgs.dejavu_fonts ]; };
        });
      });
  };
}
