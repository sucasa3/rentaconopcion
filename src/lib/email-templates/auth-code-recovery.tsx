import * as React from "react";
import { Html, Body, Text } from "@react-email/components";

// An unrecognized or bare Site URL does not tell us which environment
// requested the email. Do not include a navigation link in that case.
export function AuthCodeRecovery({ code, language }: { code?: string; language: "en" | "es" }) {
  return (
    <Html lang={language}>
      <Body>
        <Text>
          {language === "es"
            ? "Vuelve a la página donde solicitaste el acceso a SuCasa."
            : "Return to the page where you requested access to SuCasa."}
        </Text>
        {code ? (
          <Text>
            {language === "es" ? "Ingresa este código" : "Enter this code"} <strong>{code}</strong>
          </Text>
        ) : (
          <Text>
            {language === "es"
              ? "Solicita otro correo desde esa página."
              : "Request another email from that page."}
          </Text>
        )}
        <Text>
          {language === "es" ? "No compartas el código con nadie." : "Never share your code."}
        </Text>
      </Body>
    </Html>
  );
}
