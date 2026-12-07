#include <stdio.h>

int marks_summation(const int *marks, int number_of_students, char gender) {
    int inicio = (gender == 'b') ? 0 : 1;
    int soma = 0;
    for (int i = inicio; i < number_of_students; i += 2) {
        soma += *(marks + i);
    }
    return soma;
}

int main(void) {
    int n;
    int marks[1005];
    char gender;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    for (int i = 0; i < n; i++) {
        if (scanf("%d", &marks[i]) != 1) {
            return 0;
        }
    }
    if (scanf(" %c", &gender) != 1) {
        return 0;
    }
    printf("%d\n", marks_summation(marks, n, gender));
    return 0;
}
