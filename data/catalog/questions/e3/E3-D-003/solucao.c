#include <stdio.h>

int main(void) {
    int n;
    int m[100][100];
    while (scanf("%d", &n) == 1 && n != 0) {
        for (int i = 0; i < n; i++) {
            for (int j = 0; j < n; j++) {
                int dist = i;
                if (j < dist) {
                    dist = j;
                }
                if (n - 1 - i < dist) {
                    dist = n - 1 - i;
                }
                if (n - 1 - j < dist) {
                    dist = n - 1 - j;
                }
                m[i][j] = dist + 1;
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
