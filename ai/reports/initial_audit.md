# Auditoria superficial inicial — 15 de dezembro de 2026

## Fonte Kaggle: `dirty_cafe_sales.csv`

- 10 000 transações, oito colunas, oito produtos identificáveis e datas válidas de
  1 de janeiro a 31 de dezembro de 2023 (365 dias).
- 8 215 linhas têm ID, produto, data e quantidade utilizáveis para uma série de
  unidades vendidas; 1 785 ficam excluídas. Os motivos sobrepõem-se: 969 produtos,
  479 quantidades e 460 datas são inválidos ou ausentes.
- Pagamento e localização têm 3 178 e 3 961 valores inválidos ou ausentes,
  respetivamente. Não são necessários para somar unidades por produto e dia.
- Nas 8 544 linhas com quantidade, preço unitário e total numéricos, não se
  encontraram inconsistências em `quantidade × preço = total`.
- Após preparação, há 2 920 linhas diárias: 225 `complete`, 2 683 `partial` e
  12 `zero_assumed`. A presença de produtos desconhecidos em muitos dias torna
  grande parte das contagens diárias potencialmente incompleta.
- O conjunto é **sintético** e próprio para praticar limpeza. Não mede o
  desempenho de previsão num restaurante real.

## Fonte SmartRest

- 80 pratos, 113 ingredientes, 342 linhas de receita, 7 200 linhas de vendas
  sintéticas em 90 dias (4 de setembro a 2 de dezembro de 2026) e 226 lotes.
- Não foram encontrados IDs órfãos nas vendas ou receitas, divergências de unidade
  entre receita/ingrediente/inventário nem diferenças entre soma dos lotes e stock
  agregado na fotografia de 2 de dezembro.
- À data de referência de 15 de dezembro de 2026, 118 lotes têm validade anterior
  a essa data. A fotografia de inventário continua datada de 2 de dezembro; não
  representa disponibilidade operacional em 15 de dezembro.
- O conjunto é de **demonstração sintética**, apropriado para integrar receitas,
  stock e menu, não para afirmar precisão preditiva em dados reais.

## Decisão para esta etapa

As duas fontes usam agora um mesmo esquema diário e um ficheiro combinado, mas
retêm `dataset_id`, `series_id`, período e origem. Não há evidência de que um
produto genérico do café corresponda a um prato SmartRest nem de que as fontes
representem o mesmo estabelecimento. Nenhuma venda ou correspondência foi
inventada nesta preparação. Se forem criados cenários de demonstração mais tarde,
serão identificados como dados gerados e avaliados à parte.

Os números acima são reproduzíveis por `python ai/run.py audit --as-of 2026-12-15`
e `python ai/run.py prepare`; os detalhes e hashes estão em `audit.json` e
`../data/processed/manifest.json`.
