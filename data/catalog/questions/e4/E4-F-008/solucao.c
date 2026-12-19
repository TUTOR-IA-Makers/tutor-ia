#include <stdio.h>

int add_digits(int num) {
    if (num < 10) {
        return num;
    }
    int soma = 0;
    while (num > 0) {
        soma += num % 10;
        num /= 10;
    }
    return add_digits(soma);
}

int main(void) {
    int num;
    if (scanf("%d", &num) != 1) {
        return 0;
    }
    printf("%d\n", add_digits(num));
    return 0;
}
