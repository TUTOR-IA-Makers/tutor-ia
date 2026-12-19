Implemente quatro funções de comparação de strings e uma função genérica de ordenação que recebe um **ponteiro para função** comparadora:
- `int lexicographic_sort(const char *a, const char *b)`: retorna `1` se `a` deve vir depois de `b` em ordem lexicográfica crescente (`strcmp(a, b) > 0`);
- `int lexicographic_sort_reverse(const char *a, const char *b)`: retorna `1` se `a` deve vir depois de `b` em ordem lexicográfica decrescente (`strcmp(a, b) < 0`);
- `int sort_by_length(const char *a, const char *b)`: ordena por comprimento crescente (desempatando por `lexicographic_sort`);
- `int sort_by_number_of_distinct_characters(const char *a, const char *b)`: ordena pela quantidade crescente de caracteres distintos (desempatando por `lexicographic_sort`);
- `void string_sort(char **arr, int len, int (*cmp_func)(const char *a, const char *b))`: ordena o vetor de strings `arr` utilizando o ponteiro de função `cmp_func`.

Na função `main`, leia `n` ($1 \le n \le 50$), aloque dinamicamente o vetor de strings com `malloc`, execute `string_sort` com cada um dos quatro comparadores imprimindo o vetor após cada ordenação (separado por linha em branco) e libere toda a memória alocada com `free`.
