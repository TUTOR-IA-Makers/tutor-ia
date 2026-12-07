#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int n;
    while (scanf("%d", &n) == 1) {
        int **m = malloc((size_t)n * sizeof(*m));
        if (m == NULL) {
            return 0;
        }
        for (int i = 0; i < n; i++) {
            m[i] = malloc((size_t)n * sizeof(**m));
            if (m[i] == NULL) {
                for (int k = 0; k < i; k++) {
                    free(m[k]);
                }
                free(m);
                return 0;
            }
        }
        int ini = n / 3;
        int fim = n - 1 - ini;
        int centro = n / 2;
        for (int i = 0; i < n; i++) {
            for (int j = 0; j < n; j++) {
                if (i == centro && j == centro) {
                    m[i][j] = 4;
                } else if (i >= ini && i <= fim && j >= ini && j <= fim) {
                    m[i][j] = 1;
                } else if (i == j) {
                    m[i][j] = 2;
                } else if (i + j == n - 1) {
                    m[i][j] = 3;
                } else {
                    m[i][j] = 0;
                }
            }
        }
        for (int i = 0; i < n; i++) {
            for (int j = 0; j < n; j++) {
                printf("%d", m[i][j]);
            }
            printf("\n");
            free(m[i]);
        }
        free(m);
        printf("\n");
    }
    return 0;
}
