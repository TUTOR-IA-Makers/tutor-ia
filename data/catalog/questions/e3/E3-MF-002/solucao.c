#include <stdio.h>
#include <string.h>

int main(void) {
    char texto[505];
    (void)!fgets(texto, sizeof(texto), stdin);
    texto[strcspn(texto, "\r\n")] = '\0';
    printf("%s\n", strlen(texto) <= 140 ? "TWEET" : "MUTE");
    return 0;
}
