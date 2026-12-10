Dado um vetor `nums` de `n` inteiros distintos ($1 \le n \le 10$), implemente uma função recursiva com a assinatura `void subsets(const int nums[], int n, int idx, int atual[], int tam_atual)` que gere e imprima (um por linha, com elementos separados por espaço ou linha vazia para o subconjunto vazio) todos os $2^n$ subconjuntos possíveis explorando recursivamente as decisões de incluir ou omitir `nums[idx]`.

Na função `main`, leia `n` e os `n` inteiros e invoque `subsets(nums, n, 0, atual, 0)`.
