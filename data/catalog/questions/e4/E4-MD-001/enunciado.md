Dado um inteiro `n` ($1 \le n \le 8$) representando `n` pares de parênteses, implemente uma função recursiva de backtracking com a assinatura `void generate_parenthesis(int n, int abertos, int fechados, char atual[], int pos)` que gere e imprima (uma por linha, em ordem lexicográfica) todas as combinações bem-formadas de parênteses.

Na função `main`, leia `n` e invoque `generate_parenthesis(n, 0, 0, atual, 0)`.
