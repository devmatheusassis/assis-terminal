"""Textos que saem do servidor. A chave é o português; o inglês é o padrão."""
import re

LANGS = ("en", "pt")
current = "en"
EN = {
    # conexão
    "A chave privada não pôde ser lida. Confira a chave e a senha dela.": "The private key could not be read. Check the key and its passphrase.",
    "Digite a senha para conectar.": "Enter the password to connect.",
    "A identidade deste servidor mudou.": "The identity of this server has changed.",
    "Primeira conexão com este servidor.": "First connection to this server.",
    "Usuário, senha ou chave recusados pelo servidor.": "The server rejected the user, password or key.",
    "{0} não respondeu em 20 segundos.": "{0} did not respond within 20 seconds.",
    "{0} recusou a conexão. O SSH está ligado nele?": "{0} refused the connection. Is SSH enabled on it?",
    "Não achei {0} na rede ({1}).": "Could not find {0} on the network ({1}).",
    "O servidor encerrou a negociação: {0}": "The server ended the negotiation: {0}",
    "A conexão caiu.": "The connection dropped.",
    "Já há {0} sessões abertas. Encerre alguma.": "There are already {0} open sessions. Close one.",
    "Conexão não encontrada.": "Connection not found.",
    "Não consegui abrir o terminal: {0}": "Could not open the terminal: {0}",
    "Endereço inválido. Use um IP ou nome, sem http://.": "Invalid address. Use an IP or a name, without http://.",
    "Falta o usuário.": "The user is missing.",
    "Porta inválida.": "Invalid port.",
    "Não consegui ler a chave privada. Se ela tem senha, preencha a senha da chave.": "Could not read the private key. If it has a passphrase, fill it in.",
    # comandos, execuções e logs
    "(programa de tela cheia)": "(full-screen program)",
    "(começo da saída descartado, era grande demais)": "(start of the output dropped, it was too long)",
    "Escreva o comando.": "Enter the command.",
    "Execução não encontrada.": "Command not found in the history.",
    "Origem inválida.": "Invalid source.",
    "O Supervisor não respondeu.": "The Supervisor did not respond.",
    "O Supervisor respondeu com erro {0}.": "The Supervisor responded with error {0}.",
    "Abra pelo Home Assistant.": "Open it from Home Assistant.",
    "Pedido inválido.": "Invalid request.",
    # comandos que já vêm prontos
    "Verificar configuração": "Check configuration", "Reiniciar o Home Assistant": "Restart Home Assistant", "Informações do sistema": "System information",
    "Listar add-ons": "List add-ons", "Atualizar lista de add-ons locais": "Reload local add-ons", "Últimos erros do Home Assistant": "Latest Home Assistant errors",
    "Espaço em disco": "Disk space", "Maiores pastas da configuração": "Largest configuration folders", "Memória e processos": "Memory and processes", "Aparelhos na rede": "Network interfaces",
    "Sistema": "System", "Rede": "Network", "Meus comandos": "My commands",
    # tela inicial
    "Endereço": "Address", "Observador": "Observer", "nova: {0}": "new: {0}", "Disco": "Disk", "{0} GB livres de {1} GB": "{0} GB free of {1} GB",
    # pedidos remotos
    "Assis Terminal: pedido": "Assis Terminal: request", "Pedido de comando": "Command request",
    "{0} quer executar um comando de {1} linha. Toque para ler e decidir.": "{0} wants to run a {1}-line command. Tap to read it and decide.",
    "{0} quer executar um comando de {1} linhas. Toque para ler e decidir.": "{0} wants to run a {1}-line command. Tap to read it and decide.",
    "Usuário autorizado": "Authorized user", "Sem nome": "Unnamed", "Pedido de {0}": "Request from {0}",
    "Este pedido não vale mais.": "This request is no longer valid.",
    "Quem fez o pedido não pode decidir. Entre com outro usuário.": "Whoever made the request cannot decide. Sign in as another user.",
    "O comando mostrado não é o do pedido. Abra de novo.": "The command shown is not the one in the request. Open it again.",
    "(interrompido: passou de {0} minutos)": "(stopped: it ran for more than {0} minutes)",
    "Não foi possível executar: {0}": "Could not run it: {0}",
    "Não consegui ler os usuários do Home Assistant.": "Could not read the Home Assistant users.",
    # registro do add-on
    "Sessão encerrada: %s": "Session closed: %s", "Sessão aberta: %s": "Session opened: %s", "Sessão parada há muito tempo: %s": "Session idle for too long: %s", "Pedido inválido em %s: %s": "Invalid request at %s: %s",
    "Pedido ignorado: formato inválido (%s)": "Request ignored: invalid format (%s)", "Pedidos remotos sem conexão com o Home Assistant: %s": "Remote requests have no connection to Home Assistant: %s",
    "Pedido ignorado: usuário não autorizado": "Request ignored: user not authorized", "Pedido ignorado: identificação inválida ou repetida": "Request ignored: invalid or repeated id",
    "Pedido ignorado: já existe um em andamento": "Request ignored: another one is in progress", "Pedido recebido de %s": "Request received from %s",
    "Pedido recusado": "Request declined", "Pedido aprovado, executando": "Request approved, running", "Pedido concluído com código %s": "Request finished with code %s",
}
PT = {v: k for k, v in EN.items()}


def tr(text, *args):
    text = EN.get(text, text) if current == "en" else text
    return re.sub(r"\{(\d)\}", lambda m: str(args[int(m[1])]), text) if args else text


def use(lang, snippets=(), builtin=()):
    """Troca o idioma. Dos comandos salvos, só muda os que vieram prontos e não foram renomeados."""
    global current
    current = lang if lang in LANGS else "en"
    names = {c: n for n, c, *_ in builtin}
    for s in snippets:
        n = names.get(s["cmd"])
        if n and s["name"] in (n, EN.get(n)):
            s["name"] = tr(n)
        g = PT.get(s["group"], s["group"])
        if g in ("Sistema", "Rede", "Meus comandos"):
            s["group"] = tr(g)
