# Distribuição do Regicida 3D

O workflow [Release 3D](https://github.com/IsacGama/regicida/actions/workflows/release.yml) produz os pacotes x64 de Windows e Linux com o cliente Unreal Shipping, o servidor, o cliente web, o Node.js 24 e as licenças de terceiros. A máquina de quem joga não precisa da Unreal instalada.

## Criar uma versão

1. Escolha um commit já integrado à `master` e verifique os [testes](https://github.com/IsacGama/regicida/actions/workflows/ci.yml).
2. Crie uma tag nova. Use `vX.Y.Z` para a versão estável ou um sufixo como `-rc.1`, `-alpha.1` ou `-beta.1` para uma prévia. Exemplo para um commit já selecionado localmente

   ```sh
   git tag v2.0.0-rc.1
   git push origin v2.0.0-rc.1
   ```

3. Acompanhe **Actions → Release 3D**. O workflow confirma que a tag aponta para a história da `master`, executa as verificações nos dois sistemas e compila nas máquinas habilitadas. Sem máquinas de compilação, ele cria um [rascunho](https://github.com/IsacGama/regicida/releases) e lista os pacotes faltantes. Apenas colaboradores com acesso de escrita veem o rascunho.
4. Quando houver os dois arquivos, o workflow verifica os dados de versão, o commit, a estrutura, os executáveis, os arquivos de conteúdo da Unreal e os hashes dos downloads. Publica o par com `SHA256SUMS.txt`. Versões com sufixo são marcadas como prévias.

O sucesso da etapa de testes indica que o servidor, as regras e os lançadores passaram. Os testes hospedados simulam o processo do cliente 3D. Para validar a renderização, use uma máquina com GPU e o pacote da plataforma. Veja os [testes do executável](README.md#verificação).

## Compilar em uma máquina com Unreal

É possível misturar compilação local e automatizada. Use uma instalação autorizada da **Unreal Engine 5.7.4** para o sistema de destino, Git, **Node.js 24 x64** da distribuição oficial, npm, **Python 3.11+** e **ImageMagick 7** com `magick` no PATH. Em instalações personalizadas do Node, `NODE_LICENSE_FILE` pode indicar o arquivo LICENSE da mesma versão.

Use um clone limpo da tag. Execute os comandos na raiz do repositório. Cada compilação usa uma pasta temporária e deixa somente o arquivo final em `native/Saved/Release`. O empacotador recusa alterações locais e grava a revisão em `Regicida/release.json`.

### Linux x64

Use a distribuição Linux da Unreal com o toolchain de C++ e as dependências do editor. O comando abaixo usa a variável `UE_ROOT` para localizar a pasta que contém `Engine`.

```bash
git switch --detach v2.0.0-rc.1
export UE_ROOT=/opt/UE_5.7
npm ci
python3 native/Tools/release.py v2.0.0-rc.1 native/Saved/Release
```

O resultado é `Regicida-v2.0.0-rc.1-Linux-x64.tar.gz`. O formato preserva as permissões de execução.

### Windows x64

Instale o suporte Win64 da Unreal, o Visual Studio com ferramentas C++ e Windows SDK compatíveis com a UE 5.7, Git para Windows e PowerShell 7 (`pwsh`). Prefira um caminho curto para o clone, por exemplo `C:\src\regicida`. Abra o PowerShell 7.

```powershell
git switch --detach v2.0.0-rc.1
$env:UE_ROOT = 'C:\Program Files\Epic Games\UE_5.7'
npm.cmd ci
python native/Tools/release.py v2.0.0-rc.1 native/Saved/Release
```

O resultado é `Regicida-v2.0.0-rc.1-Windows-x64.zip`. Para gerar apenas a árvore de arquivos, sem o runtime embarcado, execute `pwsh -File native/Tools/package.ps1 -OutputDir C:\Temp\Regicida` com uma pasta de saída vazia.

### Anexar os pacotes e retomar

Em **Releases**, edite o rascunho da tag e anexe o arquivo gerado, sem renomeá-lo. Salve o rascunho. Em **Actions → Release 3D → Run workflow**, selecione a branch `master` e informe a tag em **version**. Com GitHub CLI autenticado, o equivalente para Linux é

```sh
gh release upload v2.0.0-rc.1 native/Saved/Release/Regicida-v2.0.0-rc.1-Linux-x64.tar.gz
gh workflow run release.yml --ref master -f version=v2.0.0-rc.1
```

Se o envio foi interrompido, repita apenas o upload afetado com `--clobber`. O workflow preserva releases já publicadas. Para corrigir o jogo depois da publicação, crie uma versão nova.

## Habilitar builds automáticos da Unreal

Os [runners padrão do GitHub](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) executam testes e publicação. A compilação nativa exige máquinas adicionais com a engine e ferramentas acima. Cada sistema pode ser habilitado separadamente.

| Sistema | Labels do runner x64 | Variável de repositório no Actions |
| --- | --- | --- |
| Linux | `self-hosted`, `Linux`, `X64`, `regicida-ue57` | `REGICIDA_UE_LINUX=true` |
| Windows | `self-hosted`, `Windows`, `X64`, `regicida-ue57` | `REGICIDA_UE_WINDOWS=true` |

Configure `UE_ROOT` no ambiente do serviço. Use Git Bash no Windows e Bash no Linux. Para controlar a concorrência, defina `UE_JOBS` e `UE_COOK_CORES`. Só habilite a variável quando a máquina estiver pronta. Se habilitada, a compilação aguardará um runner dessa plataforma.

Em repositório público, use apenas máquinas descartáveis, isoladas e sem acesso à rede interna ou a credenciais pessoais. Consulte as [orientações do GitHub](https://docs.github.com/en/actions/reference/security/secure-use#hardening-for-self-hosted-runners). Não registre a estação pessoal como runner. O fluxo de pull requests usa apenas os runners hospedados. A etapa que publica roda separadamente no GitHub e é a única com permissão de escrita.

A distribuição inclui apenas o jogo empacotado. Para distribuir comercialmente, confira os direitos sobre o conteúdo do jogo e os [termos da Unreal Engine](https://www.unrealengine.com/eula/unreal).
