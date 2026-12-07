#include <stdio.h>

int main(void) {
    char op;
    double m[12][12];
    if (scanf(" %c", &op) != 1) {
        return 0;
    }
    for (int i = 0; i < 12; i++) {
        for (int j = 0; j < 12; j++) {
            if (scanf("%lf", &m[i][j]) != 1) {
                return 0;
            }
        }
    }
    double soma = 0.0;
    int qtd = 0;
    for (int i = 0; i < 12; i++) {
        for (int j = 0; j < 12; j++) {
            if (j > i && j < 11 - i) {
                soma += m[i][j];
                qtd++;
            }
        }
    }
    if (op == 'S') {
        printf("%.1f\n", soma);
    } else {
        printf("%.1f\n", soma / qtd);
    }
    return 0;
}
