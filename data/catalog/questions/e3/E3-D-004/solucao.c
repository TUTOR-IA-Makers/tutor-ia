#include <stdio.h>

int main(void) {
    int n;
    int m[100][100];
    while (scanf("%d", &n) == 1 && n != 0) {
        for (int i = 0; i < n; i++) {
            for (int j = 0; j < n; j++) {
                int diff = i >= j ? i - j : j - i;
                m[i][j] = diff + 1;
            }
        }
        for (int i = 0; i < n; i++) {
            for (int j = 0; j < n; j++) {
                if (j == 0) {
                    printf("%3d", m[i][j]);
                } else {
                    printf(" %3d", m[i][j]);
                }
            }
            printf("\n");
        }
        printf("\n");
    }
    return 0;
}
