"""Build native archives and verify them without executing or unpacking uploads."""
import argparse
import hashlib
import json
import platform
import re
import stat
import subprocess
import tarfile
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[2]
VERSION = re.compile(r"v[0-9]+\.[0-9]+\.[0-9]+(?:-(?:alpha|beta|rc)\.[0-9]+)?")
SUFFIX = {"Linux": "tar.gz", "Windows": "zip"}
RUNTIME = {"Linux": "runtime/node", "Windows": "runtime/node.exe"}
SHIPPING = {
    "Linux": "Linux/Regicida/Binaries/Linux/Regicida-Linux-Shipping",
    "Windows": "Windows/Regicida/Binaries/Win64/Regicida-Win64-Shipping.exe",
}
LAUNCH = {"Linux": {"Jogar.sh", "Linux/Regicida.sh"},
          "Windows": {"Jogar.cmd", "Jogar.ps1", "Windows/Regicida.exe"}}
COMMON = {"Guia.md", "server/dist/index.js", "client/dist/index.html",
          "runtime/LICENSE", "Licencas.txt", "release.json"}


def filename(tag, system):
    if not VERSION.fullmatch(tag):
        raise ValueError("Use vX.Y.Z ou vX.Y.Z-rc.N (também alpha.N ou beta.N).")
    return f"Regicida-{tag}-{system}-x64.{SUFFIX[system]}"


def metadata(tag, system, sha):
    return dict(tag=tag, platform=system, architecture="x64", commit=sha, configuration="Shipping")


def checksum(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def verify(path, tag, system, sha):
    if path.name != filename(tag, system) or not 0 < path.stat().st_size < 2**31:
        raise ValueError(f"Arquivo inválido ou acima do limite de 2 GiB: {path.name}")
    linux = system == "Linux"
    required = COMMON | LAUNCH[system] | {SHIPPING[system], RUNTIME[system]}
    paks = f"{system}/Regicida/Content/Paks/"
    seen, contents = set(), set()

    def inspect(name, size, mode, open_file):
        parts = PurePosixPath(name).parts
        if not parts or parts[0] != "Regicida" or ".." in parts or "\\" in name or ":" in name:
            raise ValueError(f"Caminho inválido no pacote: {name}")
        key = "/".join(parts[1:])
        if key in seen:
            raise ValueError(f"Arquivo duplicado: {key}")
        seen.add(key)
        if key.startswith(paks) and size > 0:
            contents.add(PurePosixPath(key).suffix)
        if key not in required:
            return
        if not size or (linux and key in LAUNCH[system] | {SHIPPING[system], RUNTIME[system]}
                        and not mode & stat.S_IXUSR):
            raise ValueError(f"Arquivo vazio ou sem permissão de execução: {key}")
        with open_file() as f:
            if key == "release.json":
                if size > 2048 or json.load(f) != metadata(tag, system, sha):
                    raise ValueError("Versão, plataforma ou commit divergente no pacote.")
            if key in (SHIPPING[system], RUNTIME[system], "Windows/Regicida.exe"):
                magic = b"\x7fELF\x02" if linux else b"MZ"
                if f.read(len(magic)) != magic:
                    raise ValueError(f"Formato binário inesperado: {key}")

    if linux:
        with tarfile.open(path, "r|gz") as archive:
            for item in archive:
                if item.isdir():
                    continue
                if not item.isfile():
                    raise ValueError(f"Entrada não regular: {item.name}")
                inspect(item.name, item.size, item.mode, lambda: archive.extractfile(item))
    else:
        with zipfile.ZipFile(path) as archive:
            for item in archive.infolist():
                if item.is_dir():
                    continue
                if stat.S_ISLNK(item.external_attr >> 16):
                    raise ValueError("Link inesperado no ZIP.")
                inspect(item.filename, item.file_size, 0, lambda: archive.open(item))
            if archive.testzip():
                raise ValueError("Falha na verificação de integridade do ZIP.")
    if required - seen or not {".pak", ".utoc", ".ucas"}.issubset(contents):
        raise ValueError(f"Confira os arquivos de conteúdo da Unreal e os itens ausentes {sorted(required - seen)}.")
    print(f"{path.name} validado em {sha[:12]}", flush=True)


def pack(stage, dest, tag, system, sha):
    (stage / "release.json").write_text(json.dumps(metadata(tag, system, sha)), encoding="utf-8")
    if system == "Linux":
        with tarfile.open(dest, "w:gz", compresslevel=4) as archive:
            archive.add(stage, "Regicida", filter=anonymize)
    else:
        with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED, compresslevel=4) as archive:
            for f in sorted(stage.rglob("*")):
                if f.is_file():
                    archive.write(f, "Regicida/" + f.relative_to(stage).as_posix())
    verify(dest, tag, system, sha)


def anonymize(item):
    item.uid = item.gid = 0
    item.uname = item.gname = ""
    return item


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def build(tag, out):
    system = platform.system()
    if system not in SUFFIX or platform.machine().lower() not in ("amd64", "x86_64"):
        raise SystemExit("Compile em Linux ou Windows x64.")
    name = filename(tag, system)
    sha = git("rev-parse", "HEAD")
    if git("tag", "--list", tag) and git("rev-list", "-n1", tag) != sha:
        raise SystemExit("HEAD não corresponde à tag solicitada.")
    if git("status", "--porcelain"):
        raise SystemExit("Use um checkout limpo antes de gerar a release.")
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out) as work:
        stage = Path(work) / "stage"
        cmd = (["bash", "native/Tools/package.sh"] if system == "Linux" else
               ["pwsh", "-NoProfile", "-File", "native/Tools/package.ps1", "-OutputDir"])
        subprocess.run([*cmd, str(stage)], cwd=ROOT, check=True)
        subprocess.run(["node", "native/Tools/runtime.mjs", str(stage)], cwd=ROOT, check=True)
        if git("rev-parse", "HEAD") != sha or git("status", "--porcelain", "--untracked-files=no"):
            raise SystemExit("O código mudou durante a compilação.")
        artifact = Path(work) / name
        pack(stage, artifact, tag, system, sha)
        artifact.replace(out / name)
    print(f"{checksum(out / name)}  {out / name}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("tag")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.tag, args.output.resolve())
