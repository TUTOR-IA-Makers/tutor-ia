#include <stdio.h>

int count_operations(int num1, int num2) {
    if (num1 == 0 || num2 == 0) {
        return 0;
    }
    if (num1 >= num2) {
        return 1 + count_operations(num1 - num2, num2);
    } else {
        return 1 + count_operations(num1, num2 - num1);
    }
}

int main(void) {
    int num1, num2;
    if (scanf("%d %d", &num1, &num2) != 2) {
        return 0;
    }
    printf("%d\n", count_operations(num1, num2));
    return 0;
}
