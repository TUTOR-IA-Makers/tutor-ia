#include <stdio.h>

int combination_sum(const int candidates[], int n, int idx, int restante, int atual[], int tam_atual) {
    if (restante == 0) {
        for (int i = 0; i < tam_atual; i++) {
            if (i > 0) {
                printf(" ");
            }
            printf("%d", atual[i]);
        }
        printf("\n");
        return 1;
    }
    if (restante < 0 || idx == n) {
        return 0;
    }
    int encontrou = 0;
    atual[tam_atual] = candidates[idx];
    encontrou += combination_sum(candidates, n, idx, restante - candidates[idx], atual, tam_atual + 1);
    encontrou += combination_sum(candidates, n, idx + 1, restante, atual, tam_atual);
    return encontrou;
}

int main(void) {
    int n, target;
    int candidates[20], atual[45];
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    for (int i = 0; i < n; i++) {
        if (scanf("%d", &candidates[i]) != 1) {
            return 0;
        }
    }
    if (scanf("%d", &target) != 1) {
        return 0;
    }
    if (combination_sum(candidates, n, 0, target, atual, 0) == 0) {
        printf("NONE\n");
    }
    return 0;
}
