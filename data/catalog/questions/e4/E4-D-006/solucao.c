#include <stdio.h>

void trocar(int *a, int *b) {
    int tmp = *a;
    *a = *b;
    *b = tmp;
}

void transpor_matriz(int n, int mat[20][20]) {
    for (int i = 0; i < n; i++) {
        for (int j = i + 1; j < n; j++) {
            trocar(&mat[i][j], &mat[j][i]);
        }
    }
}

void inverter_linhas(int n, int mat[20][20]) {
    for (int i = 0; i < n; i++) {
        for (int j = 0; j < n / 2; j++) {
            trocar(&mat[i][j], &mat[i][n - 1 - j]);
        }
    }
}

void rotate(int n, int mat[20][20]) {
    transpor_matriz(n, mat);
    inverter_linhas(n, mat);
}

int main(void) {
    int n;
    int mat[20][20];
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    for (int i = 0; i < n; i++) {
        for (int j = 0; j < n; j++) {
            if (scanf("%d", &mat[i][j]) != 1) {
                return 0;
            }
        }
    }
    rotate(n, mat);
    for (int i = 0; i < n; i++) {
        for (int j = 0; j < n; j++) {
            if (j > 0) {
                printf(" ");
            }
            printf("%d", mat[i][j]);
        }
        printf("\n");
    }
    return 0;
}
