#include <stdio.h>
#include <string.h>

struct Palavra {
    char texto[55];
    int tamanho;
};

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    int ch = getchar();
    while (ch != '\n' && ch != EOF) {
        ch = getchar();
    }
    char linha[3000];
    struct Palavra palavras[60];
    for (int tc = 0; tc < n; tc++) {
        if (fgets(linha, sizeof(linha), stdin) == NULL) {
            return 0;
        }
        linha[strcspn(linha, "\r\n")] = '\0';
        int qtd = 0;
        int i = 0;
        while (linha[i] != '\0') {
            while (linha[i] == ' ') {
                i++;
            }
            if (linha[i] == '\0') {
                break;
            }
            int k = 0;
            while (linha[i] != '\0' && linha[i] != ' ') {
                palavras[qtd].texto[k++] = linha[i++];
            }
            palavras[qtd].texto[k] = '\0';
            palavras[qtd].tamanho = k;
            qtd++;
        }
        for (int a = 0; a < qtd - 1; a++) {
            for (int b = 0; b < qtd - 1 - a; b++) {
                if (palavras[b].tamanho < palavras[b + 1].tamanho) {
                    struct Palavra tmp = palavras[b];
                    palavras[b] = palavras[b + 1];
                    palavras[b + 1] = tmp;
                }
            }
        }
        for (int a = 0; a < qtd; a++) {
            if (a > 0) {
                printf(" ");
            }
            printf("%s", palavras[a].texto);
        }
        printf("\n");
    }
    return 0;
}
