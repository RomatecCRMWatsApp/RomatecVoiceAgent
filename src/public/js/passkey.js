// v3.242.0: entrar com rosto ou digital (passkey). Sem biblioteca: converte base64url <-> ArrayBuffer.
// O aparelho confere o rosto/digital; a ZAYRA só recebe a assinatura. Receita: skill login-passkey.
(function () {
  function b64ParaBuf(s) {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s); const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }
  function bufParaB64(buf) {
    const u = new Uint8Array(buf); let s = '';
    for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function suportado() { return !!window.PublicKeyCredential && !!navigator.credentials; }

  function mensagem(e) {
    const n = e && e.name;
    if (n === 'NotAllowedError' || n === 'AbortError') return 'Cancelado. Tente de novo ou entre com a senha.';
    if (n === 'InvalidStateError') return 'Este aparelho já está ativado.';
    if (n === 'SecurityError') return 'Este endereço não aceita entrar com rosto ou digital.';
    return (e && e.message) || 'Não consegui usar o rosto ou a digital.';
  }

  async function registrar(o) {
    const publicKey = Object.assign({}, o, {
      challenge: b64ParaBuf(o.challenge),
      user: Object.assign({}, o.user, { id: b64ParaBuf(o.user.id) }),
      excludeCredentials: (o.excludeCredentials || []).map(function (c) { return Object.assign({}, c, { id: b64ParaBuf(c.id) }); }),
    });
    const cred = await navigator.credentials.create({ publicKey: publicKey });
    const r = cred.response;
    return {
      id: cred.id, rawId: bufParaB64(cred.rawId), type: cred.type,
      authenticatorAttachment: cred.authenticatorAttachment || undefined,
      clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
      response: {
        clientDataJSON: bufParaB64(r.clientDataJSON),
        attestationObject: bufParaB64(r.attestationObject),
        transports: r.getTransports ? r.getTransports() : [],
      },
    };
  }

  async function autenticar(o) {
    const publicKey = Object.assign({}, o, {
      challenge: b64ParaBuf(o.challenge),
      allowCredentials: (o.allowCredentials || []).map(function (c) { return Object.assign({}, c, { id: b64ParaBuf(c.id) }); }),
    });
    const cred = await navigator.credentials.get({ publicKey: publicKey });
    const r = cred.response;
    return {
      id: cred.id, rawId: bufParaB64(cred.rawId), type: cred.type,
      authenticatorAttachment: cred.authenticatorAttachment || undefined,
      clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
      response: {
        clientDataJSON: bufParaB64(r.clientDataJSON),
        authenticatorData: bufParaB64(r.authenticatorData),
        signature: bufParaB64(r.signature),
        userHandle: r.userHandle ? bufParaB64(r.userHandle) : undefined,
      },
    };
  }

  window.Passkey = { suportado: suportado, registrar: registrar, autenticar: autenticar, mensagem: mensagem };
})();
