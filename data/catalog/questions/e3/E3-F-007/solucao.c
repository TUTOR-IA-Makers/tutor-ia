#include <stdio.h>

int main(void) {
    double a[100];
    for (int i = 0; i < 100; i++) {
        if (scanf("%lf", &a[i]) != 1) {
            return 0;
        }
    }
    for (int i = 0; i < 100; i++) {
        if (a[i] <= 10.0) {
            printf("A[%d] = %.1f\n", i, a[i]);
        }
    }
    return 0;
}
