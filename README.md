# App de contagem semanal

Código do aplicativo privado para contagem, organização por setor e pedidos. Este repositório não contém os dados reais do estabelecimento. O catálogo do HTML é fictício; mantenha o operacional e todos os dados no serviço privado.

## Rodar os testes

Execute node worker/test-week.mjs com Node 24. A suíte usa SQLite em memória. O worker depende de autenticação e dos cabeçalhos de identidade validados pela hospedagem, além da variável INVENTORY_OWNER_EMAIL e da conexão D1 DB. Não exponha estes endpoints em uma hospedagem que aceite cabeçalhos de identidade não verificados. Não há envio automático de cotação.
