'use strict';
// Textos da tela. A chave é o português; o inglês é o padrão. O servidor informa o idioma em <html lang>.
const LANG = document.documentElement.lang.startsWith('pt') ? 'pt' : 'en';
const LOCALE = LANG == 'pt' ? 'pt-BR' : /^en/.test(navigator.language) ? navigator.language : 'en-US';
const EN = {
  // navegação e terminal
  'Terminal': 'Terminal', 'Conexões': 'Connections', 'Execuções': 'History', 'Comandos': 'Commands', 'Ajustes': 'Settings',
  'Encerrar': 'Close', 'Nova sessão': 'New session', 'Encerrar a sessão?': 'Close this session?',
  'Ainda há um comando rodando em {0}. Ele será interrompido.': 'A command is still running on {0}. It will be stopped.',
  'Sessão encerrada': 'Session ended', 'Abrir de novo': 'Reopen', 'Reconectando…': 'Reconnecting…', 'Conectando…': 'Connecting…',
  'A sessão continua rodando no servidor': 'The session keeps running on the server', 'Rodando há {0}': 'Running for {0}', 'Comando oculto': 'Hidden command',
  'Parar': 'Stop', 'Pronto': 'Ready', 'Concluir': 'Done', 'Este servidor não informa o resultado dos comandos': 'This server does not report command results',
  'Buscar no terminal': 'Search the terminal', 'Buscar (Ctrl+Shift+F)': 'Search (Ctrl+Shift+F)', 'Copiar texto do terminal': 'Copy terminal text', 'Copiar texto': 'Copy text',
  'Nenhuma sessão aberta': 'No open sessions', 'Abra o terminal do Home Assistant ou conecte em outro computador.': 'Open the Home Assistant terminal or connect to another computer.',
  'Abrir terminal': 'Open terminal', 'Escolher conexão': 'Choose a connection', 'Execuções desta sessão': 'Commands in this session',
  'Cada comando aparece aqui com o resultado e o tempo que levou.': 'Each command shows up here with its result and how long it took.',
  'Anterior': 'Previous', 'Próximo': 'Next', 'Fechar busca': 'Close search', 'Copiar do terminal': 'Copy from terminal',
  'Segure sobre o texto para escolher um trecho.': 'Press and hold the text to select part of it.', 'Copiar última saída': 'Copy last output', 'Copiar seleção': 'Copy selection', 'Copiar tudo': 'Copy all', 'Saída copiada': 'Output copied',
  'Sem conexão. Tentando voltar…': 'Offline. Trying to reconnect…', 'O terminal foi reiniciado.': 'The terminal was restarted.', 'Letra {0}': 'Font size {0}',
  'Seções': 'Sections', 'Sessões abertas': 'Open sessions', 'Teclas especiais': 'Special keys', 'Digite um comando': 'Type a command',
  // conectar
  'Abrir sessão': 'Open session', 'Terminal deste servidor': 'Terminal of this server', 'Nova conexão': 'New connection', 'Conectando em {0}…': 'Connecting to {0}…',
  'A identidade do servidor mudou': 'The server identity has changed', 'Confiar neste servidor?': 'Trust this server?',
  '{0} apresentou uma identidade diferente da anterior. Isso é normal se ele foi reinstalado. Se não foi, não conecte: outro aparelho pode estar no lugar dele.': '{0} presented a different identity than before. This is normal if it was reinstalled. If it was not, do not connect: another device may be taking its place.',
  'Nova identidade': 'New identity', 'É a primeira conexão com {0}. A identidade fica guardada, e você será avisado se ela mudar.': 'This is the first connection to {0}. Its identity will be saved, and you will be warned if it changes.',
  'Identidade': 'Identity', 'Confiar na nova': 'Trust the new one', 'Confiar e conectar': 'Trust and connect', 'Entrar em {0}': 'Sign in to {0}', 'Senha de {0}': 'Password for {0}',
  'Usada só nesta conexão. Para não digitar sempre, salve a senha ou uma chave na conexão.': 'Used for this connection only. To avoid typing it every time, save the password or a key in the connection.',
  'Editar conexão': 'Edit connection', 'Conectar': 'Connect', 'Não deu para conectar': 'Could not connect', 'Tentar de novo': 'Try again',
  'Há algo rodando agora': 'Something is running', 'Executar este comando?': 'Run this command?', '{0} ainda está ocupado. O texto será enviado para o programa em execução.': '{0} is still busy. The text will be sent to the running program.',
  'Em {0}:': 'On {0}:', 'Executar': 'Run', 'Inserir': 'Insert',
  // teclas e linha de comando
  'Colar': 'Paste', 'Para cima': 'Up', 'Para baixo': 'Down', 'Para a esquerda': 'Left', 'Para a direita': 'Right', 'Interromper': 'Interrupt', 'Alternar linha de comando': 'Toggle command line',
  'Linha de comando ligada': 'Command line on', 'Digitação direta no terminal': 'Typing directly in the terminal', 'Esta sessão terminou. Abra de novo.': 'This session has ended. Reopen it.', 'Sem conexão. Seu texto continua aqui.': 'Offline. Your text is still here.',
  'Segure o dedo no campo e toque em Colar.': 'Press and hold the field, then tap Paste.', 'Texto para colar': 'Text to paste', 'Não há texto copiado': 'There is no copied text', 'Segure o dedo no campo de comando e toque em Colar': 'Press and hold the command field and tap Paste', 'Copiar a saída do último comando': 'Copy the output of the last command', 'Ainda não há saída para copiar': 'There is no output to copy yet', 'Escolher trecho': 'Select text', 'Colar várias linhas?': 'Paste several lines?', 'Aqui cada linha será executada assim que for colada.': 'Here each line runs as soon as it is pasted.',
  // execuções
  'Terminou com erro': 'Finished with an error', 'Sem permissão para executar': 'Permission denied', 'Comando não encontrado': 'Command not found', 'Interrompido por você': 'Interrupted by you', 'Encerrado à força': 'Killed', 'O programa travou': 'The program crashed', 'Encerrado': 'Terminated', 'Pausado': 'Paused',
  'Executando': 'Running', 'Sessão encerrada antes do fim': 'Session closed before it finished', 'Executado com sucesso': 'Completed successfully', 'Deu certo': 'Success', 'Terminou sem informar o resultado': 'Finished without reporting a result', 'código {0}': 'code {0}',
  'Hoje': 'Today', 'Ontem': 'Yesterday', 'Detalhes da execução': 'Command details', 'Comando': 'Command', 'Comando em': 'Command in', 'Saída': 'Output', 'levou {0}': 'took {0}',
  'Ainda sem saída.': 'No output yet.', 'A saída não foi guardada.': 'The output was not saved.', 'O comando não escreveu nada.': 'The command printed nothing.',
  'Executar de novo': 'Run again', 'Copiar comando': 'Copy command', 'Salvar comando': 'Save command', 'Copiar saída': 'Copy output', 'Apagar': 'Delete', 'Comando copiado': 'Command copied',
  'Execuções e logs': 'History and logs', 'Meus comandos': 'My commands', 'Logs do sistema': 'System logs', 'Buscar comando': 'Search commands', 'Conexão': 'Connection', 'Todas': 'All', 'Todos': 'All', 'Com erro': 'Failed', 'Rodando': 'Running',
  'Nada com esse filtro': 'Nothing matches this filter', 'Nenhum comando ainda': 'No commands yet', 'O que você executar no terminal aparece aqui, com o resultado e a saída.': 'What you run in the terminal shows up here, with its result and output.', 'Carregar mais': 'Load more',
  'Origem do log': 'Log source', 'Atualizar': 'Refresh', 'Filtrar linhas': 'Filter lines', 'Ao vivo': 'Live', 'Copiar': 'Copy', 'Tudo': 'Everything', 'Avisos e erros': 'Warnings and errors', 'Só erros': 'Errors only', 'Nenhuma linha com esse filtro.': 'No lines match this filter.', 'Carregando…': 'Loading…', 'Log copiado': 'Log copied',
  // conexões
  'Conectar em': 'Connect to', 'Editar': 'Edit', 'Nova': 'New', 'Novo': 'New',
  'Adicione aqui os computadores e servidores da sua rede. A conexão sai do Home Assistant, então funciona também quando você está fora da rede.': 'Add the computers and servers on your network here. The connection is made by Home Assistant, so it also works when you are away.',
  'Nome': 'Name', 'Servidor da sala': 'Living room server', 'Endereço na rede': 'Network address', 'Porta': 'Port', 'Usuário': 'User', 'Senha': 'Password', 'Chave SSH': 'SSH key', 'Senha da chave, se tiver': 'Key passphrase, if any', 'Criar uma chave nova': 'Create a new key', 'Cor': 'Color',
  'Acompanhar comandos': 'Track commands', 'Mostra o resultado de cada comando. Desligue se o aparelho não abrir a sessão.': 'Shows the result of each command. Turn it off if the device will not open a session.',
  'Senha (salva; deixe vazio para manter)': 'Password (saved; leave empty to keep it)', 'Senha (vazio para perguntar sempre)': 'Password (empty to always ask)', 'Chave privada (salva; deixe vazio para manter)': 'Private key (saved; leave empty to keep it)', 'Chave privada': 'Private key',
  'Salvar': 'Save', 'Salvar e conectar': 'Save and connect', 'Excluir': 'Delete', 'Rode isto uma vez no servidor, entrando com a senha, para ele aceitar a chave:': 'Run this once on the server, signing in with the password, so it accepts the key:',
  'Cole a chave privada ou crie uma nova.': 'Paste the private key or create a new one.', 'Conexão salva': 'Connection saved', 'Excluir {0}?': 'Delete {0}?', 'A conexão e a senha ou chave salva serão apagadas. O histórico de execuções continua.': 'The connection and its saved password or key will be deleted. The command history stays.',
  // comandos salvos
  'Comandos salvos': 'Saved commands', 'Buscar': 'Search', 'Buscar comando salvo': 'Search saved commands', 'Inserir sem executar': 'Insert without running', 'Nenhum comando': 'No commands', 'Editar comando': 'Edit command', 'Grupo': 'Group',
  'Confirmar antes de executar': 'Confirm before running', 'Para o que reinicia ou apaga algo': 'For anything that restarts or deletes something', 'Comando salvo': 'Command saved', 'Excluir este comando?': 'Delete this command?',
  // pedidos remotos
  'Pedidos remotos': 'Remote requests', 'O pedido expirou': 'The request expired', 'Pedido de comando': 'Command request', '{0} quer executar': '{0} wants to run', 'Comando completo, {0} linha': 'Full command, {0} line', 'Comando completo, {0} linhas': 'Full command, {0} lines',
  'Motivo informado': 'Stated reason', 'Recusar': 'Decline', 'Só execute se entender e esperar este pedido.': 'Only run it if you understand and expected this request.', 'Role até o fim do comando para poder executar.': 'Scroll to the end of the command to be able to run it.', 'Expira em {0}': 'Expires in {0}', 'Pedido recusado': 'Request declined',
  'Há um pedido esperando': 'A request is waiting', 'Executando o pedido…': 'Running the request…', 'Indisponível agora': 'Unavailable right now', 'Quem pode pedir': 'Who can ask', 'Use um usuário só para isso. Ele não consegue aprovar': 'Use a dedicated user. That user cannot approve',
  'Avisar em': 'Notify', 'O toque no aviso abre o pedido aqui': 'Tapping the notification opens the request here', 'Receber pedidos': 'Accept requests', 'Nada roda sem o seu toque em Executar': 'Nothing runs until you tap Run', 'Ninguém': 'Nobody', 'Sem aviso': 'No notification',
  'Escolha antes quem pode pedir': 'First choose who can ask', 'Receber pedidos remotos?': 'Accept remote requests?', 'O usuário escolhido poderá pedir comandos que mexem na configuração, nos apps e nos backups. Cada um só roda se você ler e tocar em Executar.': 'The chosen user will be able to request commands that touch the configuration, apps and backups. Each one only runs if you read it and tap Run.', 'Ligar': 'Turn on',
  // ajustes
  'Tamanhos': 'Sizes', 'Letra do terminal': 'Terminal font', 'No celular, também dá para beliscar o terminal': 'On a phone, you can also pinch the terminal', 'Botões e barras': 'Buttons and bars', 'Abas, teclas, linha de comando e menu': 'Tabs, keys, command line and menu', 'Telas e janelas': 'Pages and dialogs', 'Conexões, Execuções, Comandos e Ajustes': 'Connections, History, Commands and Settings',
  'Diminuir:': 'Decrease:', 'Aumentar:': 'Increase:', 'Voltar ao padrão': 'Reset to default', 'Vale para todos os aparelhos': 'Applies to all devices',
  'Neste aparelho': 'On this device', 'Terminal do Home Assistant': 'Home Assistant terminal', 'Histórico de execuções': 'Command history',
  'Comece o comando com um espaço para ele não ir para o histórico, por exemplo quando tiver uma senha.': 'Start a command with a space to keep it out of the history, for example when it contains a password.',
  'Atalhos no computador': 'Keyboard shortcuts', 'Ctrl+C copia quando há texto selecionado e interrompe quando não há. Ctrl+V cola. Ctrl+Shift+F busca.': 'Ctrl+C copies when text is selected and interrupts when it is not. Ctrl+V pastes. Ctrl+Shift+F searches.',
  'Grafite': 'Graphite', 'Preto': 'Black', 'Floresta': 'Forest', 'Claro': 'Light', 'Linha de comando separada': 'Separate command line', 'Campo próprio para escrever, com sugestões e correção antes de enviar': 'A dedicated field to type in, with suggestions and editing before sending',
  'Só no toque': 'Touch only', 'Sempre': 'Always', 'Nunca': 'Never', 'Vibrar': 'Vibrate', 'Quando um comando dá erro ou demora para terminar': 'When a command fails or takes a while to finish',
  'O zsh colore enquanto você digita e sugere o que já usou. Vale para novas sessões': 'zsh colors as you type and suggests what you used before. Applies to new sessions', 'Tela inicial': 'Welcome screen', 'Nome na tela inicial': 'Name on the welcome screen', 'Símbolo da tela inicial': 'Symbol on the welcome screen', 'Vale para novas sessões': 'Applies to new sessions', 'Aparece desenhado ao lado do símbolo. Vale para novas sessões': 'Drawn next to the symbol. Applies to new sessions', 'Nome salvo. Abra uma sessão nova para ver': 'Name saved. Open a new session to see it', 'IP, endereços, versões e disco ao abrir uma sessão': 'IP, addresses, versions and disk when a session opens',
  'Encerrar sessões paradas': 'Close idle sessions', 'Sem uso e sem comando rodando': 'Not in use and with no command running', '1 hora': '1 hour', '6 horas': '6 hours', '1 dia': '1 day', '7 dias': '7 days', '30 dias': '30 days', '90 dias': '90 days',
  'Guardar a saída': 'Save output', 'Desligado, fica só o comando e o resultado': 'When off, only the command and its result are kept', 'Manter por': 'Keep for', 'Até 5.000 execuções': 'Up to 5,000 commands', 'Apagar tudo': 'Delete all', 'Remove os comandos e as saídas guardadas': 'Removes the saved commands and outputs',
  'Apagar todo o histórico?': 'Delete the whole history?', 'Os comandos e as saídas guardadas serão apagados para sempre.': 'The saved commands and outputs will be deleted forever.', 'Histórico apagado': 'History deleted',
  // geral
  'Sem conexão com o Home Assistant.': 'No connection to Home Assistant.', 'O acesso expirou. Abra a página de novo.': 'Your access expired. Reload the page.', 'O terminal não respondeu (erro {0}).': 'The terminal did not respond (error {0}).',
  'Fechar': 'Close', 'Cancelar': 'Cancel', 'Copiado': 'Copied', 'O navegador não deixou copiar': 'The browser blocked copying',
};
const _ = (s, ...a) => (LANG == 'pt' ? s : EN[s] ?? s).replace(/\{(\d)\}/g, (m, i) => a[i] ?? '');
const num = v => LANG == 'pt' ? String(v).replace('.', ',') : String(v);
for (const e of document.querySelectorAll('[aria-label],[placeholder]')) for (const k of ['aria-label', 'placeholder']) if (e.hasAttribute(k)) e.setAttribute(k, _(e.getAttribute(k)));
