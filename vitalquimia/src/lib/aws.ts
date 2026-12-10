// Configuración común de los clientes de AWS (S3 y DynamoDB).
// En Vercel: el rol de AWS_ROLE_ARN vía OIDC (sin llaves). En otros entornos: la cadena estándar
// de AWS (perfil SSO, rol adjunto…). Ver README → "Credenciales de AWS sin llaves".
import "server-only";
import { awsCredentialsProvider } from "@vercel/functions/oidc";

export function awsClientConfig(sessionName: string) {
  return {
    region: process.env.AWS_REGION,
    credentials: process.env.AWS_ROLE_ARN
      ? awsCredentialsProvider({
          roleArn: process.env.AWS_ROLE_ARN,
          roleSessionName: sessionName,
          clientConfig: { region: process.env.AWS_REGION },
        })
      : undefined,
  };
}
