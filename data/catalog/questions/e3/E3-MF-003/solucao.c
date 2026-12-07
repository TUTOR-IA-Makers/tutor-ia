#include <stdio.h>
#include <string.h>

int main(void) {
    char palavra[25];
    (void)!scanf("%24s", palavra);
    printf("%s\n", strlen(palavra) >= 10 ? "palavrao" : "palavrinha");
    return 0;
}
