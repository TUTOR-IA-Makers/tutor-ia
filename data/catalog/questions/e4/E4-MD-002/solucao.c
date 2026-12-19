#include <stdio.h>

int posicao_segura(const int colunas[], int linha, int col) {
    for (int i = 0; i < linha; i++) {
        int diff_col = colunas[i] - col;
        if (diff_col < 0) {
            diff_col = -diff_col;
        }
        if (colunas[i] == col || diff_col == linha - i) {
            return 0;
        }
    }
    return 1;
}

int contar_solucoes(int colunas[], int linha, int n) {
    if (linha == n) {
        return 1;
    }
    int total = 0;
    for (int col = 0; col < n; col++) {
        if (posicao_segura(colunas, linha, col)) {
            colunas[linha] = col;
            total += contar_solucoes(colunas, linha + 1, n);
        }
    }
    return total;
}

int total_n_queens(int n) {
    int colunas[12];
    return contar_solucoes(colunas, 0, n);
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    printf("%d\n", total_n_queens(n));
    return 0;
}
