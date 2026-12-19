Dado um vetor `nums` de `n` inteiros distintos ($1 \le n \le 6$), implemente duas funções:
- `void trocar(int *a, int *b)`: troca dois elementos inteiros por referência;
- `void permute(int nums[], int inicio, int n)`: gera recursivamente por backtracking todas as permutações possíveis de `nums`, aplicando e desfazendo trocas com `trocar`, e imprime cada permutação em uma linha.

Na função `main`, leia `n` e os `n` inteiros e invoque `permute(nums, 0, n)`.
