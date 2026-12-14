# Catálogo de itens e gemas

Extraído em 14/12/2026 do `poe2-toolkit` local, usando as tabelas do patch `1.0.0.3.3`.

- 5.372 itens, incluindo bases e uniques.
- 1.349 gemas, com requisitos por nível, dados de descrição por nível e arte das descrições.
- 4.486 arquivos PNG distintos, compartilhados quando a mesma imagem serve para mais de uma entrada.
- Imagens ausentes: Zalatl's Ire, Gatecrasher e Silver Wolves Heirloom.
- Dados e imagens em `app/screen/catalog/`, cerca de 184 MB. O projeto já copia essa pasta para a saída da compilação.

## Uso no aplicativo

`index.html` carrega `js/catalog.js`. O objeto `Catalog` lê os arquivos locais sob demanda, sem Node nem rede na instalação do usuário:

```js
await Catalog.search('items', 'Vaal');
await Catalog.search('gems', 'Ice Nova', { category: 'active', limit: 40 });
await Catalog.item('Vaal Cuirass');
const gem = await Catalog.gem('SkillGemIceNova');
await Catalog.icon(gem.icon ?? gem.itemArt);
await Catalog.manifest();
```

A busca retorna `{ total, entries }`. A leitura de uma entrada ou imagem ausente retorna `null`. A leitura de uma gema inclui os requisitos e os dados por nível. Falhas de leitura geram erro em português e permitem tentar novamente.

O catálogo fornece dados de referência. Os números da build continuam saindo do motor do PoB. As versões dos dados e do motor são independentes: uma entrada no catálogo não prova que o motor fixado a suporta. Nos uniques, o toolkit não fornece a base nem todos os modificadores; campos não preenchidos não significam requisito zero. Esta mudança não cria uma tela de seleção nem permite equipar itens ou trocar gemas do catálogo.

## Repetir a extração

```powershell
node app/tools/extract-toolkit-catalog.mjs
node app/tools/check-toolkit-catalog.mjs
```

O primeiro comando reutiliza a extração e o patch registrados em `.ggpk-extract/config.json` no toolkit. Para outra pasta do toolkit, passe o caminho como primeiro argumento. Para outra saída, passe o segundo argumento. Não atualiza automaticamente o motor nem as tabelas do jogo.

## Conferido

Contagens, assinatura PNG de todas as imagens, busca, leitura de item, leitura de gema com dados por nível, resolução de imagens e entradas inexistentes passaram. Sintaxe JavaScript conferida. Não foi feito um novo pacote nem validação na janela do Windows nesta conversa.
