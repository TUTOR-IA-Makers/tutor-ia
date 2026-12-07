#include <stdio.h>

int main(void) {
    int x[10];
    for (int i = 0; i < 10; i++) {
        if (scanf("%d", &x[i]) != 1) {
            return 0;
        }
        if (x[i] <= 0) {
            x[i] = 1;
        }
    }
    for (int i = 0; i < 10; i++) {
        printf("X[%d] = %d\n", i, x[i]);
    }
    return 0;
}
