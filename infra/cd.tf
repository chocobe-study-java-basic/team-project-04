locals {
  github_oidc_host = "token.actions.githubusercontent.com"
  # GitHub의 변경 불가 OIDC subject는 저장소와 소유자의 이름에 숫자 ID를 함께 사용합니다.
  github_deploy_subject = "repo:prgrms-be-devcourse@88020948/NBE12-14-final-5line@1454643628:environment:production"
}

data "aws_iam_openid_connect_provider" "github" {
  url = "https://${local.github_oidc_host}"
}

resource "aws_iam_role" "app_ssm" {
  name = "${local.name_prefix}ec2-ssm"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "ec2.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "app_ssm" {
  role       = aws_iam_role.app_ssm.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_instance_profile" "app_ssm" {
  name = "${local.name_prefix}ec2-ssm"
  role = aws_iam_role.app_ssm.name

  depends_on = [aws_iam_role_policy_attachment.app_ssm]
}

resource "aws_ssm_document" "check_deploy_connection" {
  name            = "${local.name_prefix}check-deploy-connection"
  document_type   = "Command"
  document_format = "JSON"

  # 연결 확인 단계에서 실행할 명령은 Compose 버전 조회로 한정합니다.
  content = jsonencode({
    schemaVersion = "2.2"
    description   = "Check that Docker Compose is available on the deployment instance."
    mainSteps = [{
      action = "aws:runShellScript"
      name   = "checkDockerCompose"
      inputs = {
        runCommand = ["docker compose version"]
      }
    }]
  })
}

resource "aws_ssm_document" "deploy_release" {
  name            = "${local.name_prefix}deploy-release"
  document_type   = "Command"
  document_format = "JSON"

  content = jsonencode({
    schemaVersion = "2.2"
    description   = "Deploy the published OUTPICK images on the existing Compose project."
    parameters = {
      ReleaseVersion = {
        type              = "String"
        interpolationType = "ENV_VAR"
        allowedPattern    = "^v(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)$"
      }
      BackendDigest = {
        type              = "String"
        interpolationType = "ENV_VAR"
        allowedPattern    = "^sha256:[0-9a-f]{64}$"
      }
      FrontendDigest = {
        type              = "String"
        interpolationType = "ENV_VAR"
        allowedPattern    = "^sha256:[0-9a-f]{64}$"
      }
    }
    mainSteps = [{
      action = "aws:runShellScript"
      name   = "deployRelease"
      inputs = {
        timeoutSeconds = "480"
        runCommand     = [file("${path.module}/scripts/deploy-release.sh")]
      }
    }]
  })
}

resource "aws_iam_role" "github_deploy" {
  name = "${local.name_prefix}github-deploy"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = data.aws_iam_openid_connect_provider.github.arn }
      Condition = {
        StringEquals = {
          "${local.github_oidc_host}:aud" = "sts.amazonaws.com"
          "${local.github_oidc_host}:sub" = local.github_deploy_subject
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "github_deploy" {
  name = "check-deploy-connection"
  role = aws_iam_role.github_deploy.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = "ssm:SendCommand"
      Resource = [
        aws_instance.app.arn,
        aws_ssm_document.check_deploy_connection.arn,
        aws_ssm_document.deploy_release.arn,
      ]
      }, {
      Effect   = "Allow"
      Action   = "ssm:GetCommandInvocation"
      Resource = "*"
    }]
  })
}

output "github_deploy_role_arn" {
  description = "GitHub Actions가 OIDC로 사용할 AWS 배포 역할 ARN"
  value       = aws_iam_role.github_deploy.arn
}

output "ssm_check_deploy_document_name" {
  description = "EC2에서 Docker Compose 버전을 확인할 SSM 명령 문서 이름"
  value       = aws_ssm_document.check_deploy_connection.name
}

output "ssm_deploy_document_name" {
  description = "GitHub Actions가 기존 EC2에 이미지를 배포할 때 실행할 SSM 명령 문서 이름"
  value       = aws_ssm_document.deploy_release.name
}
