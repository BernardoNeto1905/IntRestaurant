# SmartRest-AR — módulo de dados e IA

Este diretório contém a primeira etapa do módulo de IA: contratos de dados, auditoria
superficial e preparação de séries diárias. O menu em `../SmartRestAR-Menu/` não é
alterado por este módulo.

## Fontes

- `data/raw/cafe/dirty_cafe_sales.csv`: cópia do ficheiro fornecido pelo utilizador,
  publicado em [Kaggle](https://www.kaggle.com/datasets/ahmedmohamed2003/cafe-sales-dirty-data-for-cleaning-training).
  É um conjunto **sintético**, intencionalmente sujo, para ensaios de limpeza.
- `data/raw/smartrest/*.csv`: cópias dos CSV de demonstração do menu SmartRest.
  Também são dados **sintéticos**.

As duas fontes são unidas **no esquema**, não tratadas como vendas do mesmo
restaurante. `dataset_id` e `series_id` impedem que produtos do café em 2023 sejam
interpretados como pratos SmartRest em 2026. Não se fabricaram vendas ou relações
entre produtos para esta etapa.

## Executar

Requer apenas Python 3.11+ e a biblioteca padrão. A partir da raiz do repositório:

```powershell
python ai/run.py audit --as-of 2026-12-15
python ai/run.py prepare
python -m unittest discover -s ai/tests -v
```

`audit` escreve `reports/audit.json`. `prepare` escreve:

- `data/processed/cafe_transactions_clean.csv`: transações com produto, data e quantidade válidos;
- `data/processed/cafe_rejected.csv`: IDs e motivos de exclusão;
- `data/processed/cafe_daily.csv`: série diária dos oito produtos do café;
- `data/processed/smartrest_daily.csv`: série diária dos pratos SmartRest;
- `data/processed/sales_daily_combined.csv`: união das séries com proveniência;
- `data/processed/manifest.json`: contagens, pressupostos e hashes das fontes.

Os outputs são determinísticos para os mesmos ficheiros de entrada. O período é
preenchido por produto/prato entre a primeira e última data da respetiva fonte.
Um zero sem registo explícito recebe `quality_flag=zero_assumed`; dias afetados por
transações sujas recebem `partial`. Estes valores não são prova de vendas reais.

## O que falta depois desta etapa

O próximo trabalho é auditar um conjunto de transações de restaurante adequado à
avaliação preditiva, criar divisões temporais, referências simples e modelos, e
implementar previsão, necessidades de ingredientes, alertas, ranking e simulação.
O ficheiro do café não substitui essa avaliação, pois também é sintético. Ver
`CONTRACTS.md` para o contrato proposto com o backend.
