const SECRET = "section.secret:not(.revealed)";

function parse(html) {
    return new DOMParser().parseFromString(String(html ?? ""), "text/html");
}

export function stripSecrets(html) {
    const doc = parse(html);
    const secrets = doc.body.querySelectorAll(SECRET);
    if (!secrets.length) return String(html ?? "");
    for (const section of secrets) section.remove();
    return doc.body.innerHTML;
}

export function hasSecrets(html) {
    return Boolean(parse(html).body.querySelector(SECRET));
}
