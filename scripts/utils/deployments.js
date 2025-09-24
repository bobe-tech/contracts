const fs = require("fs");
const path = require("path");

/**
 * Сохранение адреса контракта после деплоя
 */
function saveDeployment(network, contractName, contractAddress, additionalData = {}) {
  const networkName = network?.name || network;
  const deploymentsDir = path.join(__dirname, "../../deployments", networkName);
  
  // Создаем директорию если не существует
  if (!fs.existsSync(deploymentsDir)) {
    fs.mkdirSync(deploymentsDir, { recursive: true });
  }
  
  const deploymentFile = path.join(deploymentsDir, "deployed-addresses.json");
  
  let deployments = {};
  if (fs.existsSync(deploymentFile)) {
    deployments = JSON.parse(fs.readFileSync(deploymentFile, "utf8"));
  }
  
  deployments[contractName] = {
    address: contractAddress,
    deployedAt: new Date().toISOString(),
    blockNumber: additionalData.blockNumber || null,
    transactionHash: additionalData.transactionHash || null,
    ...additionalData
  };
  
  fs.writeFileSync(deploymentFile, JSON.stringify(deployments, null, 2));
  
  console.log(`✅ Deployment saved: ${contractName} at ${contractAddress}`);
  console.log(`   File: ${deploymentFile}`);
  
  return deployments;
}

/**
 * Загрузка адресов контрактов
 */
function loadDeployments(network) {
  const networkName = network?.name || network;
  const deploymentFile = path.join(__dirname, "../../deployments", networkName, "deployed-addresses.json");
  
  if (!fs.existsSync(deploymentFile)) {
    console.log(`⚠️  No deployments found for network: ${networkName}`);
    return {};
  }
  
  return JSON.parse(fs.readFileSync(deploymentFile, "utf8"));
}

/**
 * Получение адреса конкретного контракта
 */
function getDeployedAddress(network, contractName) {
  const deployments = loadDeployments(network);
  
  if (!deployments[contractName]) {
    throw new Error(`Contract ${contractName} not found in deployments for network ${network}`);
  }
  
  return deployments[contractName].address;
}

/**
 * Проверка существования деплоя
 */
function isDeployed(network, contractName) {
  const deployments = loadDeployments(network);
  return !!deployments[contractName];
}

/**
 * Обновление данных деплоя
 */
function updateDeployment(network, contractName, updateData) {
  const networkName = network?.name || network;
  const deploymentFile = path.join(__dirname, "../../deployments", networkName, "deployed-addresses.json");
  
  if (!fs.existsSync(deploymentFile)) {
    throw new Error(`No deployments found for network: ${networkName}`);
  }
  
  const deployments = JSON.parse(fs.readFileSync(deploymentFile, "utf8"));
  
  if (!deployments[contractName]) {
    throw new Error(`Contract ${contractName} not found in deployments`);
  }
  
  deployments[contractName] = {
    ...deployments[contractName],
    ...updateData,
    updatedAt: new Date().toISOString()
  };
  
  fs.writeFileSync(deploymentFile, JSON.stringify(deployments, null, 2));
  
  console.log(`✅ Deployment updated: ${contractName}`);
  
  return deployments[contractName];
}

/**
 * Сохранение proxy implementation адреса
 */
function saveProxyImplementation(network, contractName, proxyAddress, implementationAddress, proxyAdminAddress = null) {
  return saveDeployment(network, contractName, proxyAddress, {
    isProxy: true,
    implementation: implementationAddress,
    proxyAdmin: proxyAdminAddress
  });
}

module.exports = {
  saveDeployment,
  loadDeployments,
  getDeployedAddress,
  isDeployed,
  updateDeployment,
  saveProxyImplementation
};