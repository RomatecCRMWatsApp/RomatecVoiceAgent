#!/usr/bin/env python3
"""Busca e baixa mídia livre do Openverse (api.openverse.org/v1) com crédito.
Uso:
  openverse.py buscar imagem|audio "termo" [--n 10] [--todas-licencas]
  openverse.py baixar imagem|audio ID [ID ...] --pasta DIR
Só biblioteca padrão. Por padrão filtra licenças que permitem uso comercial e modificação."""
import argparse
import json
import os
import re
import sys
import urllib.parse
import urllib.request

API = "https://api.openverse.org/v1"
TIPO = {"imagem": "images", "audio": "audio", "som": "audio"}
UA = {"User-Agent": "romatec-openverse-skill/1.0"}


def _get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def buscar(tipo, termo, n, todas):
    q = {"q": termo, "page_size": max(1, min(n, 50))}
    if not todas:
        q["license_type"] = "commercial,modification"
    dados = json.loads(_get(f"{API}/{TIPO[tipo]}/?{urllib.parse.urlencode(q)}"))
    for it in dados.get("results", []):
        lic = f"{it.get('license', '').upper()} {it.get('license_version') or ''}".strip()
        print(f"{it['id']} | {it.get('title') or '(sem título)'} | {it.get('creator') or '?'} | {lic} | {it.get('foreign_landing_url') or ''}")
    print(f"-- {dados.get('result_count', 0)} resultados no total", file=sys.stderr)


def baixar(tipo, ids, pasta):
    os.makedirs(pasta, exist_ok=True)
    cred = os.path.join(pasta, "CREDITOS.md")
    for i in ids:
        it = json.loads(_get(f"{API}/{TIPO[tipo]}/{urllib.parse.quote(i)}/"))
        url = it.get("url")
        if not url:
            print(f"{i}: sem arquivo para baixar", file=sys.stderr)
            continue
        ext = os.path.splitext(urllib.parse.urlparse(url).path)[1] or (".jpg" if tipo == "imagem" else ".mp3")
        nome = re.sub(r"[^0-9A-Za-z_-]+", "_", (it.get("title") or i))[:40] + "_" + i[:8] + ext
        caminho = os.path.join(pasta, nome)
        with open(caminho, "wb") as fh:
            fh.write(_get(url))
        linha = it.get("attribution") or f"{it.get('title')} por {it.get('creator')} ({it.get('license')})"
        with open(cred, "a", encoding="utf-8") as fh:
            fh.write(f"- {nome}: {linha} — {it.get('foreign_landing_url') or ''}\n")
        print(f"{caminho}  [{it.get('license', '').upper()} {it.get('license_version') or ''}]")


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("buscar"); b.add_argument("tipo", choices=TIPO); b.add_argument("termo")
    b.add_argument("--n", type=int, default=10); b.add_argument("--todas-licencas", action="store_true")
    d = sub.add_parser("baixar"); d.add_argument("tipo", choices=TIPO); d.add_argument("ids", nargs="+")
    d.add_argument("--pasta", required=True)
    a = ap.parse_args()
    try:
        if a.cmd == "buscar":
            buscar(a.tipo, a.termo, a.n, a.todas_licencas)
        else:
            baixar(a.tipo, a.ids, a.pasta)
    except Exception as e:  # noqa: BLE001
        print(f"erro: {e} (se for 403/ENOTFOUND, a rede da sessão precisa liberar api.openverse.org)", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
