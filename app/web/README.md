# Tela nova do POB Zen (React + TypeScript)

A tela roda dentro da janela do aplicativo (WebView2). O motor, a ponte e a janela são os mesmos da versão anterior.

## Compilar e testar

- `npm ci` instala as dependências; `npm run check` confere os tipos; `npm test` roda os testes curtos.
- `..\build-package.ps1 -Out POB-Zen-react` compila a tela e o aplicativo em `app\dist\POB-Zen-react`.
- `OficinaDeBuilds.exe --classic` abre a tela anterior no mesmo aplicativo.
- `tests/compare-equipment.mjs` faz as mesmas trocas na versão anterior e na nova e compara números, arquivo salvo e tempo.
- `tests/equipment-window-tests.mjs` percorre a tela com cliques e teclas reais e grava capturas.
- `tests/compare-gems.mjs` e `tests/gems-window-tests.mjs` fazem o mesmo para Gemas. `PORT` troca a porta de teste.
- `tests/gems-preview-tests.mjs` confere se a prévia de uma gema dá o mesmo número que a mudança feita.
- `scripts/gemas.mjs` gera os textos das gemas em `public/gemas`. Não editar à mão; a pasta fica fora do Git.

## Onde fica cada coisa

| Pasta em `src` | Conteúdo |
| --- | --- |
| `bridge` | Mensagens com tipos entre a tela e o aplicativo. Só aqui se fala com o motor. |
| `builds` | Build aberta, desfazer, salvar e importar. |
| `equipamento` | Inventário, ficha, troca, colar e editor de item. |
| `gemas` | Habilidades com os suportes, ficha da gema e janela de escolher gemas. |
| `resumo`, `avisos`, `trade` | Uma área por pasta. |
| `comum` | Peças e traduções usadas por mais de uma área. |
| `estilos` | `kit.css` e `moldura.css` vêm do kit de design; o resto é de cada tela. |

## Regras

- A tela nunca refaz uma conta do motor: ela pede e mostra.
- Texto importado entra como texto, nunca como HTML. A política de segurança da página continua `default-src 'self'`.
- O motor atende um pedido por vez, inclusive os silenciosos. Não peça um cálculo que ninguém vai ver.
- Uma área nova ganha uma pasta própria e só reaproveita o que está em `comum`.
- `tests/tree-window-tests.mjs` testa a Árvore na janela real (busca, ficha, alocar, remover, atributo, teclado, desfazer, tamanhos de janela), comparando com um segundo motor. O mapa é o desenho atual de `screen/js/tree`, carregado por `src/arvore/desenho.ts`.
- Todos os números e Comparar: `node tests/compare-window-tests.mjs build.xml outra-build.xml pasta-de-capturas` (janela real). Use uma outra build da mesma versão da árvore para testar o mapa colorido e uma de versão diferente para testar o aviso.
- `tests/create-window-tests.mjs` e `tests/update-window-tests.mjs`: criar item do zero e atualizar do jogo na janela real.
- `tests/overlay-window-tests.mjs`: abre a janela de preço sobre o jogo pelo atalho (o texto do item é enviado como o aplicativo faz) e grava capturas; as respostas do site de trade são simuladas.
