#include <stdio.h>

double pow_recursivo(double base, long long exp) {
    if (exp == 0) {
        return 1.0;
    }
    double metade = pow_recursivo(base, exp / 2);
    if (exp % 2 == 0) {
        return metade * metade;
    }
    return base * metade * metade;
}

double my_pow(double x, int n) {
    long long exp = n;
    if (exp < 0) {
        x = 1.0 / x;
        exp = -exp;
    }
    return pow_recursivo(x, exp);
}

int main(void) {
    double x;
    int n;
    if (scanf("%lf %d", &x, &n) != 2) {
        return 0;
    }
    printf("%.5f\n", my_pow(x, n));
    return 0;
}
