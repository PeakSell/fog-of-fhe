import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployed = await deploy("FogOfFHE", {
    from: deployer,
    log: true,
  });

  console.log(`FogOfFHE contract: `, deployed.address);
};
export default func;
func.id = "deploy_fogOfFHE"; // id required to prevent reexecution
func.tags = ["FogOfFHE"];
