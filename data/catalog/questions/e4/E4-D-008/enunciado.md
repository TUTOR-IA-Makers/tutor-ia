Dado um vetor de inteiros `nums` ordenado em ordem não decrescente ($0 \le \text{numsSize} \le 10000$), implemente três funções:
- `int buscar_primeiro(const int nums[], int n, int target)`: retorna o primeiro índice de ocorrência de `target` em `nums` ou `-1` se não existir;
- `int buscar_ultimo(const int nums[], int n, int target)`: retorna o último índice de ocorrência de `target` em `nums` ou `-1` se não existir;
- `void search_range(const int nums[], int n, int target, int *first, int *last)`: utiliza as duas funções anteriores e grava os limites inicial e final nos ponteiros `first` e `last` por referência.

Na função `main`, leia `n`, os `n` inteiros e `target`, invoque `search_range` e imprima `<first> <last>`.
