#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int lexicographic_sort(const char *a, const char *b) {
    return strcmp(a, b) > 0;
}

int lexicographic_sort_reverse(const char *a, const char *b) {
    return strcmp(a, b) < 0;
}

int sort_by_length(const char *a, const char *b) {
    size_t la = strlen(a);
    size_t lb = strlen(b);
    if (la != lb) {
        return la > lb;
    }
    return lexicographic_sort(a, b);
}

int contar_distintos(const char *s) {
    int freq[256] = {0};
    int distintos = 0;
    for (int i = 0; s[i] != '\0'; i++) {
        unsigned char c = (unsigned char)s[i];
        if (!freq[c]) {
            freq[c] = 1;
            distintos++;
        }
    }
    return distintos;
}

int sort_by_number_of_distinct_characters(const char *a, const char *b) {
    int da = contar_distintos(a);
    int db = contar_distintos(b);
    if (da != db) {
        return da > db;
    }
    return lexicographic_sort(a, b);
}

void string_sort(char **arr, int len, int (*cmp_func)(const char *a, const char *b)) {
    for (int i = 0; i < len - 1; i++) {
        for (int j = 0; j < len - 1 - i; j++) {
            if (cmp_func(arr[j], arr[j + 1])) {
                char *tmp = arr[j];
                arr[j] = arr[j + 1];
                arr[j + 1] = tmp;
            }
        }
    }
}

void imprimir_vetor(char **arr, int n) {
    for (int i = 0; i < n; i++) {
        printf("%s\n", arr[i]);
    }
}

int main(void) {
    int n;
    char buf[105];
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    char **arr = (char **)malloc((size_t)n * sizeof(char *));
    if (arr == NULL) {
        return 0;
    }
    for (int i = 0; i < n; i++) {
        if (scanf("%100s", buf) != 1) {
            return 0;
        }
        arr[i] = (char *)malloc(strlen(buf) + 1);
        strcpy(arr[i], buf);
    }
    string_sort(arr, n, lexicographic_sort);
    imprimir_vetor(arr, n);
    printf("\n");
    string_sort(arr, n, lexicographic_sort_reverse);
    imprimir_vetor(arr, n);
    printf("\n");
    string_sort(arr, n, sort_by_length);
    imprimir_vetor(arr, n);
    printf("\n");
    string_sort(arr, n, sort_by_number_of_distinct_characters);
    imprimir_vetor(arr, n);
    for (int i = 0; i < n; i++) {
        free(arr[i]);
    }
    free(arr);
    return 0;
}
