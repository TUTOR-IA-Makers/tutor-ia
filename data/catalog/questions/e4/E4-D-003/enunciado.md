Construímos uma tabela de `n` linhas (indexadas a partir de `1`). Na primeira linha escrevemos `0`. Em cada linha subsequente, substituímos cada ocorrência de `0` por `01` e cada ocorrência de `1` por `10`.

Implemente uma função recursiva com a assinatura `int kth_grammar(int n, int k)` ($1 \le n \le 30$, $1 \le k \le 2^{n-1}$) que retorne o `k`-ésimo símbolo (indexado a partir de `1`) da linha `n` sem construir explicitamente as linhas. Na função `main`, leia `n` e `k`, chame `kth_grammar(n, k)` e imprima o resultado.
