# FazToDo

Recriação *clean-room*, offline-first e em PWA, do app de tarefas analisado em `../Todoist Planner e To do List vv12352 MOD - TekMods.com.apk`.
O APK foi inspecionado com o MCP **REA** (manifest, componentes, recursos de cor e strings). Nenhum código do app original foi copiado:
o comportamento e a organização das telas vieram da análise, e todo o código é novo.

## O que a análise do APK mostrou

| Item | Valor |
|---|---|
| Pacote / versão | `com.todoist` · v12352 · minSdk 26 · targetSdk 36 |
| Telas (activities) | ~70: Home, Quick Add, detalhe da tarefa, projetos, etiquetas, filtros, Produtividade/Karma, lembretes, widgets, templates, equipes, Pro |
| Permissões | notificações, alarmes exatos, localização (lembretes por geofence), microfone, contatos, biometria |
| Temas | Todoist, Escuro, Moonstone, Tangerine, Dourado, Mirtilo, Couve, Lavanda, Framboesa (paletas lidas de `colors.xml`) |
| Prioridades | p1 `#d1453b` · p2 `#eb8909` · p3 `#246fe0` · p4 `#999999` |
| Karma | níveis em 500 / 2 500 / 5 000 / 7 500 / 10 000 / 20 000 / 30 000 pontos |

## O que foi recriado

- **Núcleo**: Entrada, Hoje (com atrasadas e “Reagendar”), Em breve, projetos aninhados, seções, subtarefas, prioridades, etiquetas, prazo, duração, lista e quadro.
- **Quick Add em linguagem natural** (pt-BR e inglês): `amanhã 9h #Trabalho @foco p1 por 30 min {30/11} !15mb`, `toda segunda e quarta`, `todo dia 5`, `every! month`.
- **Recorrência** completa (dias, semanas com dias específicos, meses, anos, “a partir da conclusão”, data final).
- **Filtros** com `&`, `|`, `!`, parênteses, `##subprojetos`, `7 dias`, `atrasadas`, `sem data`, `pesquisa:` etc.
- **Produtividade**: metas diária/semanal, sequências (dias de folga e modo férias), Karma com níveis e tendência.
- **Lembretes**: relativos e absolutos, urgentes (alerta em tela cheia), notificações do navegador com ações Concluir / Adiar.
- **Temas**, atalhos de teclado (`q`/`a` adicionar, `/` pesquisar, `m` menu, `g` + `i|t|u|p|s|f`), arrastar e soltar, desfazer.
- **PWA**: instalável, funciona offline (service worker), dados em `localStorage`, exportar/importar JSON.

## Fora do escopo (dependem do backend do original)

Login e sincronização na nuvem, equipes e colaboradores, Pro, assistente de IA (Ramble), templates online, widgets do Android e lembretes por localização (geofence não existe em PWA).

## Desenvolvimento

```bash
npm install
npm run dev        # http://localhost:5173
npm run typecheck
npm test           # lógica: parser, recorrência, filtros, Karma, store
npm run build && npm run preview
```

Estrutura: `src/lib` (modelo, store, parser, recorrência, filtros, Karma, lembretes), `src/components` (UI compartilhada, tarefas, seletores), `src/views` (listas, quadro, Em breve), `src/pages` (Produtividade, Atividade, Filtros e etiquetas, Configurações).
