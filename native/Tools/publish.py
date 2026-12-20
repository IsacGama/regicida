"""GitHub-hosted publication step. It never runs binaries from a draft."""
import json
import os
import subprocess
from pathlib import Path

from release import SUFFIX, checksum, filename, verify


def gh(*args, **kwargs):
    return subprocess.run(["gh", *args], check=True, **kwargs)


def api(route, *args):
    raw = gh("api", route, *args, stdout=subprocess.PIPE)
    return json.loads(raw.stdout)


def summary(message):
    print(message, flush=True)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            print(message, file=f)


def publish(repo, tag, revision, targets, folder):
    names = {filename(tag, system): system for system in SUFFIX}
    checks = folder / "SHA256SUMS.txt"
    base = f"repos/{repo}"
    route = f"{base}/releases"
    folder.mkdir(exist_ok=True)
    if api(f"{base}/commits/{tag}")["sha"] != revision:
        raise ValueError("A tag mudou durante a execução.")

    pages = api(route + "?per_page=100", "--paginate", "--slurp")
    draft = next((r for page in pages for r in page if r["tag_name"] == tag), None)
    if draft and not draft["draft"]:
        summary(f"Versão já publicada e preservada em {draft['html_url']}")
        return
    notes = (
        f"Regicida {tag} · Unreal Engine 5.7.4\n\n"
        "Baixe o arquivo da sua plataforma e extraia a pasta inteira. "
        "O servidor local e o Node.js já estão incluídos.\n\n"
        "- Windows x64 · Abra **Jogar.cmd**.\n"
        "- Linux x64 · Execute **./Jogar.sh**.\n\n"
        f"[Guia do jogo](https://github.com/{repo}/blob/{revision}/native/Guia.md)"
    )
    if not draft:
        draft = api(route, "-f", f"tag_name={tag}", "-f", f"target_commitish={revision}",
                    "-f", f"name=Regicida {tag}", "-f", f"body={notes}",
                    "-F", "draft=true", "-F", f"prerelease={str('-' in tag).lower()}")
    release = f"{route}/{draft['id']}"
    assets = {a["name"]: a for a in draft["assets"]}
    if set(assets) - set(names) - {checks.name}:
        raise ValueError("Há arquivos inesperados no rascunho. Revise-os antes de publicar.")

    hashes, missing, uploads = {}, [], []
    for name, system in names.items():
        path = folder / name
        if system in targets:
            if not path.is_file():
                raise ValueError(f"A compilação de {system} não produziu {name}.")
            uploads.append(path)
        elif name in assets:
            asset = assets[name]
            if asset["state"] != "uploaded":
                raise ValueError(f"Upload incompleto. Reenvie com gh release upload {tag} {name} --clobber")
            with path.open("wb") as f:
                gh("api", f"{route}/assets/{asset['id']}", "-H", "Accept: application/octet-stream", stdout=f)
        else:
            missing.append(name)
            continue
        verify(path, tag, system, revision)
        hashes[name] = checksum(path)

    if hashes:
        checks.write_text("".join(f"{h}  {name}\n" for name, h in hashes.items()), encoding="utf-8")
        uploads.append(checks)
        hashes[checks.name] = checksum(checks)
        changed = [p for p in uploads if assets.get(p.name, {}).get("digest") != "sha256:" + hashes[p.name]]
        if changed:
            gh("release", "upload", tag, *map(str, changed), "--repo", repo, "--clobber")

    if missing:
        summary(f"### Rascunho de {tag}\n\nPacotes pendentes para {revision}\n\n"
                + "\n".join(f"- \x60{name}\x60" for name in missing)
                + f"\n\n[Preparar os pacotes](https://github.com/{repo}/blob/{revision}/native/RELEASES.md)"
                + "\n\nAnexe os pacotes ao rascunho e execute **Release 3D** novamente para a mesma tag.")
        return

    # Compare GitHub's server-side digests with the bytes that passed validation.
    current = api(release)
    remote = {a["name"]: a.get("digest") for a in current["assets"] if a["state"] == "uploaded"}
    expected = {name: "sha256:" + value for name, value in hashes.items()}
    if (not current["draft"] or current["tag_name"] != tag or remote != expected
            or len(current["assets"]) != len(expected) or api(f"{base}/commits/{tag}")["sha"] != revision):
        raise ValueError("A tag ou os arquivos da release mudaram. Confira o rascunho.")
    result = api(release, "-X", "PATCH", "-F", "draft=false", "-F", f"prerelease={str('-' in tag).lower()}")
    summary(f"### [Regicida {tag}]({result['html_url']})\n\nWindows e Linux x64, commit {revision}.")


if __name__ == "__main__":
    publish(os.environ["GITHUB_REPOSITORY"], os.environ["TAG"], os.environ["REVISION"],
            json.loads(os.environ["TARGETS"]), Path("packages"))
