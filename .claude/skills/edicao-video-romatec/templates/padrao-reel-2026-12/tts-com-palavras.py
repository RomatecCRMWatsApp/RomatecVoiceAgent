import sys, ssl, asyncio, json, edge_tts.communicate as c, edge_tts
c._SSL_CTX = ssl.create_default_context(cafile="/root/.ccr/ca-bundle.crt")
async def main(txt, out, rate):
    com = edge_tts.Communicate(txt, "pt-BR-FranciscaNeural", rate=rate, boundary="WordBoundary")
    words = []
    with open(out, "wb") as f:
        async for ch in com.stream():
            if ch["type"] == "audio": f.write(ch["data"])
            elif ch["type"] == "WordBoundary": words.append({"t": ch["offset"]/1e7, "d": ch["duration"]/1e7, "w": ch["text"]})
    json.dump(words, open(out + ".json", "w"), ensure_ascii=False)
asyncio.run(main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv)>3 else "+0%"))
